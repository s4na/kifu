import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { latestChange, post, request, withDatabase } from "./api";
import { check, fault, histories } from "./history";

const checkpoints = {
  none: "別件のみ編集",
  edit: "タイトルを再編集",
  save: "同じ内容で保存",
  update: "同じタイトルで更新",
};
const resaves = [checkpoints.save, checkpoints.update];
const edit = fc.record({
  item: fc.constantFrom(0, 1),
  beforeUndo: fc.constantFrom("none", "edit", "save", "update"),
});

oracleProperty({
  id: "undo",
  law: {
    statement:
      "同じ内容を再保存しても直近の変更を1回だけ取り消せる。別件の編集は残り、古い変更の取り消しは拒否される。",
    authority: "docs/usage.md#アクティビティ",
    limits: "2件のタイトルの変更と取り消し。作成の取り消しは対象外。",
  },
  histories: histories(
    fc.array(edit, { minLength: 1, maxLength: 6 }),
    [
      { item: 0, beforeUndo: "none" },
      { item: 0, beforeUndo: "edit" },
      { item: 1, beforeUndo: "save" },
      { item: 0, beforeUndo: "update" },
    ],
    {
      name: "変更せずに再保存",
      enters: resaves,
      build([first, second = first, ...rest]) {
        return [{ ...first, beforeUndo: "save" }, { ...second, beforeUndo: "update" }, ...rest];
      },
    },
  ),
  reached(_, trace) {
    return resaves.filter((name) => trace.some((row) => row.checkpoint === name));
  },
  model(steps) {
    const titles = ["A", "B"];
    return steps.flatMap(({ item, beforeUndo }, i) => {
      titles[1 - item] = `別件${i}`;
      // 同じイシューを別のタイトルに変更したときだけ、取り消せる履歴が入れ替わる。
      const latest = beforeUndo !== "edit";
      if (!latest) titles[item] = `再編集${i}`;
      return [
        { latest, canUndo: true },
        { status: latest ? 200 : 400, titles: [...titles] },
        { status: 400, titles: [...titles] },
      ];
    });
  },
  driver(steps, observe) {
    withDatabase(() => {
      const ids = ["A", "B"].map((title) => post("/api/save", { kind: "issue", title }).id);
      function rename(id: number, title: string) {
        const [{ version }] = post("/api/list", { id });
        post("/api/update", { id, version, title });
      }
      for (const [i, { item, beforeUndo }] of steps.entries()) {
        const id = ids[item];
        rename(id, `編集${i}`);
        const change = latestChange(id);
        rename(ids[1 - item], `別件${i}`);
        if (beforeUndo === "edit") rename(id, `再編集${i}`);
        if (beforeUndo === "save") {
          const [current] = post("/api/list", { id });
          post("/api/save", current);
        }
        if (beforeUndo === "update") rename(id, `編集${i}`);
        const activity = post("/api/activity", { item_id: id }).activities?.[0];
        observe(checkpoints[beforeUndo], {
          latest: activity?.id === change,
          canUndo: !!activity?.can_undo,
        });
        for (const label of ["取り消し", "再送"]) {
          const { status } = request("/api/undo", { id: change });
          const rows = post("/api/list", {});
          observe(`${i} ${label}`, {
            status,
            titles: ids.map((key) => rows.find((r) => r.id === key)!.title),
          });
        }
      }
    });
  },
  check,
  calibrations: [
    fault("取り消しを二重に受理", (row: { status: number }) => ({ ...row, status: 200 })),
  ],
});

const writes = ["save", "update", "move", "check", "saveSame"] as const;
oracleProperty({
  id: "stale-write",
  law: {
    statement: "他の編集が先に確定した後は、古い版の書き込みに409を返し、保存内容も版も変えない。",
    authority: "docs/development.md#swagger-ui-で仕様を確認する",
    limits: "2人が同じ版を取得した後に順番に送信する。スレッド間の競合は再現しない。",
  },
  histories: histories(
    fc.array(fc.constantFrom(...writes), { minLength: 1, maxLength: 8 }),
    ["move", "save", "update", "check"],
    {
      name: "古い版で各操作を送信",
      enters: writes,
      build(steps) {
        return [...steps.slice(0, 3), ...writes];
      },
    },
  ),
  reached(steps) {
    return new Set(steps);
  },
  model(steps) {
    return steps.map((_, i) => ({
      status: 409,
      title: `確定${i}`,
      state: "todo",
      done: false,
      unchanged: true,
    }));
  },
  driver(steps, observe) {
    withDatabase(() => {
      let draft = post("/api/save", {
        kind: "issue",
        title: "初版",
        status: "todo",
        todos: [{ title: "確認", done: false }],
      });
      for (const [i, action] of steps.entries()) {
        const { id, version } = draft;
        const accepted = post("/api/update", { id, version, title: `確定${i}` });
        const stale = { id, version, status: "done" } as const;
        const send = {
          save: () => request("/api/save", draft),
          // 最新と内容が一致しても、読み出した版が古ければ保存できない。
          saveSame: () => request("/api/save", { ...draft, title: `確定${i}` }),
          move: () => request("/api/move", stale),
          update: () => request("/api/update", stale),
          check: () => request("/api/check", { id, version, index: 0, title: "確認", done: true }),
        };
        const { status } = send[action]();
        [draft] = post("/api/list", { id });
        observe(`${i} ${action}`, {
          status,
          title: draft.title,
          state: draft.status,
          done: draft.todos?.[0].done,
          unchanged: draft.version === accepted.version,
        });
      }
    });
  },
  check,
  calibrations: [
    fault("競合時にTODOが変わる", (row: { done: boolean }) => ({ ...row, done: true })),
  ],
});
