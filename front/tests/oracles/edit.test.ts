import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { latestChange, post, request, withDatabase } from "./api";
import { check, fault, histories } from "./history";

oracleProperty({
  id: "undo",
  law: {
    statement:
      "直近の変更だけを1回取り消せる。別のイシューの編集は残り、古い取り消しは拒否される。",
    authority: "docs/usage.md#アクティビティ",
    limits: "2件のタイトルの変更と取り消し。作成の取り消しは対象外。",
  },
  histories: histories(
    fc.array(fc.record({ item: fc.constantFrom(0, 1), undoPrevious: fc.boolean() }), {
      minLength: 1,
      maxLength: 6,
    }),
    [
      { item: 0, undoPrevious: false },
      { item: 0, undoPrevious: true },
      { item: 1, undoPrevious: false },
    ],
  ),
  model(steps) {
    const titles = ["A", "B"];
    return steps.flatMap(({ item, undoPrevious }, i) => {
      titles[1 - item] = `別件${i}`;
      if (undoPrevious) titles[item] = `再編集${i}`;
      return [
        { status: undoPrevious ? 400 : 200, titles: [...titles] },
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
      for (const [i, { item, undoPrevious }] of steps.entries()) {
        const id = ids[item];
        rename(id, `編集${i}`);
        const change = latestChange(id);
        rename(ids[1 - item], `別件${i}`);
        if (undoPrevious) rename(id, `再編集${i}`);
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

const write = fc.constantFrom("save", "update", "move", "check");
oracleProperty({
  id: "stale-write",
  law: {
    statement: "他の編集が先に確定した後は、古い版の書き込みに409を返し、保存内容も版も変えない。",
    authority: "docs/development.md#swagger-ui-で仕様を確認する",
    limits: "2人が同じ版を取得した後に順番に送信する。スレッド間の競合は再現しない。",
  },
  histories: histories(fc.array(write, { minLength: 1, maxLength: 8 }), [
    "move",
    "save",
    "update",
    "check",
  ]),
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
