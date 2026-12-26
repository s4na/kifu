import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { post, request, withDatabase } from "./api";
import { check, fault, histories } from "./history";

const cards = ["A", "B", "C"];
const card = fc.integer({ min: 0, max: cards.length - 1 });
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

oracleProperty({
  id: "parents",
  law: {
    statement: "自身や子孫を親にする更新を拒否し、拒否後も親子関係を保つ。",
    authority: "docs/usage.md#イシューを整理する",
    limits: "未アーカイブのイシュー間で親を設定・解除する。",
  },
  histories: histories(
    fc.array(fc.record({ child: card, parent: fc.option(card) }), { minLength: 1, maxLength: 8 }),
    [
      { child: 1, parent: 0 },
      { child: 2, parent: 1 },
      { child: 0, parent: 2 },
      { child: 1, parent: null },
      { child: 0, parent: 2 },
      { child: 2, parent: 2 },
    ],
  ),
  model(steps) {
    let parents: (number | null)[] = cards.map(() => null);
    return steps.map(({ child, parent }) => {
      const candidate = parents.with(child, parent);
      // 3件なら親を3回たどれば、循環しない限り必ず根に着く。
      let cursor: number | null = child;
      for (let i = 0; i < cards.length && cursor !== null; i++) cursor = candidate[cursor];
      if (cursor === null) parents = candidate;
      return { status: cursor === null ? 200 : 400, parents };
    });
  },
  driver(steps, observe) {
    withDatabase(() => {
      const ids = createCards();
      for (const [i, { child, parent }] of steps.entries()) {
        const id = ids[child];
        const [{ version }] = post("/api/list", { id });
        const { status } = request("/api/update", {
          id,
          version,
          parent_id: parent === null ? 0 : ids[parent],
        });
        const rows = post("/api/list", { kind: "issue" });
        const parents = ids.map((key) => {
          const row = rows.find((r) => r.id === key)!;
          return row.parent_id ? ids.indexOf(row.parent_id) : null;
        });
        observe(`親変更 ${i}`, { status, parents });
      }
    });
  },
  check,
  calibrations: [fault("自身を親にできる", (row: { status: number }) => ({ ...row, status: 200 }))],
});
