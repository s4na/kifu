import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { post, request, withDatabase } from "./api";
import { check, fault, histories } from "./history";

const cards = ["A", "B", "C"];
const card = fc.integer({ min: 0, max: cards.length - 1 });
const misplaced = "別の列にあるカードの前への移動を拒否";
const inserted = "指定したカードの直前に挿入";
function createCards() {
  return cards.map((title) => post("/api/save", { kind: "issue", title, status: "todo" }).id);
}

oracleProperty({
  id: "kanban",
  law: {
    statement:
      "移動したカードだけが指定位置に移り、他のカードの相対順は変わらない。無効な移動は列を変えない。",
    authority: "docs/usage.md#表示とビュー、backend/internal/item/move.go の before_id",
    limits: "やる・完了の2列で、未アーカイブの3枚を移動する。",
  },
  histories: histories(
    fc.array(
      fc.record({ from: card, to: fc.constantFrom("todo", "done"), before: fc.option(card) }),
      { minLength: 1, maxLength: 8 },
    ),
    [
      { from: 2, to: "todo", before: 0 },
      { from: 1, to: "done", before: null },
      { from: 0, to: "done", before: 1 },
      { from: 1, to: "todo", before: 0 },
    ],
    {
      name: "移動先の列を変えて再試行",
      enters: [misplaced, inserted],
      build(steps) {
        const before = steps[0].from;
        const from = (before + 1) % cards.length;
        return [
          { from: before, to: "done", before: null },
          { from, to: "todo", before },
          { from, to: "done", before },
          ...steps.slice(0, 5),
        ];
      },
    },
  ),
  model(steps) {
    const columns = { todo: [...cards], done: [] as string[] };
    return steps.map(({ from, to, before }) => {
      const valid = before === null || (before !== from && columns[to].includes(cards[before]));
      if (valid) {
        columns.todo = columns.todo.filter((x) => x !== cards[from]);
        columns.done = columns.done.filter((x) => x !== cards[from]);
        const target = columns[to];
        target.splice(
          before === null ? target.length : target.indexOf(cards[before]),
          0,
          cards[from],
        );
      }
      return { status: valid ? 200 : 400, todo: [...columns.todo], done: [...columns.done] };
    });
  },
  reached(steps, _, expected) {
    return steps.flatMap(({ from, before }, i) => {
      if (before === null || before === from) return [];
      return [expected[i].status === 400 ? misplaced : inserted];
    });
  },
  driver(steps, observe) {
    withDatabase(() => {
      const ids = createCards();
      const column = (status: string) =>
        post("/api/browse", { mode: "kanban", status }).items.map((row) => row.title);
      for (const [i, { from, to, before }] of steps.entries()) {
        const id = ids[from];
        const [{ version }] = post("/api/list", { id });
        const { status } = request("/api/move", {
          id,
          version,
          status: to,
          before_id: before === null ? undefined : ids[before],
        });
        observe(`移動 ${i}`, { status, todo: column("todo"), done: column("done") });
      }
    });
  },
  check,
  calibrations: [
    fault("列内の順序が逆", (row: { done: string[] }) => ({ ...row, done: row.done.toReversed() })),
  ],
});

const parentEdit = fc.record(
  { child: card, parent: fc.option(card), archive: fc.boolean() },
  { requiredKeys: ["child", "parent"] },
);
const archivedCandidate = "アーカイブ後の新規指定を拒否";
const retainedParent = "アーカイブした親を保って編集";
const archivedStates = [archivedCandidate, retainedParent];

oracleProperty({
  id: "parents",
  law: {
    statement:
      "自分自身や子孫、アーカイブ済みの項目を新たに親にする更新は拒否する。親をアーカイブした後も子は編集できる。",
    authority: "docs/usage.md#イシューを整理する",
    limits: "3件のイシュー間で親を設定・解除する。保存直前に親をアーカイブ・復元する場合も含む。",
  },
  histories: histories(
    fc.array(parentEdit, { minLength: 1, maxLength: 8 }),
    [
      { child: 1, parent: 0, archive: true },
      { child: 1, parent: 0, archive: false },
      { child: 2, parent: 1 },
      { child: 0, parent: 2 },
      { child: 1, parent: null },
      { child: 0, parent: 2 },
      { child: 2, parent: 2 },
    ],
    {
      name: "親の選択後にアーカイブ",
      enters: archivedStates,
      build(steps) {
        // 3件を親・子・孫の順につなぎ、孫の親を付け替える直前に候補をアーカイブする。
        const parent = steps[0].child;
        const child = (parent + 1) % cards.length;
        const grandchild = (parent + 2) % cards.length;
        return [
          { child, parent },
          { child: grandchild, parent: child },
          { child: grandchild, parent, archive: true },
          { child, parent },
          ...steps.slice(0, 4),
        ];
      },
    },
  ),
  model(steps) {
    let parents: (number | null)[] = cards.map(() => null);
    const archived = cards.map(() => false);
    const titles = [...cards];
    return steps.map(({ child, parent, archive }, i) => {
      if (parent !== null && archive !== undefined) archived[parent] = archive;
      const candidate = parents.with(child, parent);
      // 3件なら親を3回たどれば、循環しない限り必ず根に着く。
      let cursor: number | null = child;
      for (let n = 0; n < cards.length && cursor !== null; n++) cursor = candidate[cursor];
      const valid =
        cursor === null && (parent === null || !archived[parent] || parents[child] === parent);
      if (valid) {
        parents = candidate;
        titles[child] = `編集${i}`;
      }
      return { status: valid ? 200 : 400, parents, titles: [...titles], archived: [...archived] };
    });
  },
  reached(steps, _, expected) {
    return steps.flatMap(({ child, parent }, i) => {
      const { archived, parents } = expected[i];
      if (parent === null || child === parent || archived[child] || !archived[parent]) return [];
      if (parents[child] === parent) return [retainedParent];
      // 直前まで有効だった最上位の候補なら、循環が原因の拒否とは区別できる。
      return !expected[i - 1]?.archived[parent] && parents[parent] === null
        ? [archivedCandidate]
        : [];
    });
  },
  driver(steps, observe) {
    withDatabase(() => {
      const ids = createCards();
      for (const [i, { child, parent, archive }] of steps.entries()) {
        const id = ids[child];
        const [{ version }] = post("/api/list", { id, query: "archived:all" });
        if (parent !== null && archive !== undefined)
          post("/api/archive", { id: ids[parent], archived: archive });
        const { status } = request("/api/update", {
          id,
          version,
          title: `編集${i}`,
          parent_id: parent === null ? 0 : ids[parent],
        });
        const rows = post("/api/list", { kind: "issue", query: "archived:all" });
        const issues = ids.map((key) => rows.find((r) => r.id === key)!);
        observe(`親変更 ${i}`, {
          status,
          parents: issues.map((row) => (row.parent_id ? ids.indexOf(row.parent_id) : null)),
          titles: issues.map((row) => row.title),
          archived: issues.map((row) => Boolean(row.archived_at)),
        });
      }
    });
  },
  check,
  calibrations: [fault("自身を親にできる", (row: { status: number }) => ({ ...row, status: 200 }))],
});
