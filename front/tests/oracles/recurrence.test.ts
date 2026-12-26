import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { latestChange, post, withDatabase } from "./api";
import { check, fault, histories } from "./history";

const cycle = fc.record({
  complete: fc.constantFrom("move", "save", "update"),
  editNext: fc.boolean(),
  undo: fc.boolean(),
});
const recompleted = "次回分を編集→完了を取り消し→再完了";

oracleProperty({
  id: "recurring-issue",
  law: {
    statement:
      "再完了しても次回分は同じ1件で、編集内容を保つ。3月は元の指定日と最新の営業日設定に従う。",
    authority: "docs/usage.md#繰り返し",
    limits: "1月に始まる毎月の繰り返し。翌営業日に繰り越し、終了日は設定しない。",
  },
  histories: histories(
    fc.record({
      year: fc.integer({ min: 2024, max: 2032 }),
      day: fc.integer({ min: 28, max: 31 }),
      holiday: fc.boolean(),
      cycles: fc.array(cycle, { minLength: 2, maxLength: 4 }),
    }),
    {
      year: 2028,
      day: 31,
      holiday: true,
      cycles: [
        { complete: "move", editNext: true, undo: true },
        { complete: "update", editNext: false, undo: false },
        { complete: "save", editNext: false, undo: true },
      ],
    },
    {
      name: recompleted,
      enters: [recompleted],
      // 最初の取り消しまでを指定し、日付や再完了の方法は生成ごとに変える。
      build(history) {
        const { cycles } = history;
        return {
          ...history,
          cycles: cycles.with(0, { ...cycles[0], editNext: true, undo: true }),
        };
      },
    },
  ),
  reached(_, trace) {
    return trace.some(({ checkpoint }) => checkpoint === recompleted) ? [recompleted] : [];
  },
  model({ year, day, holiday, cycles }) {
    const february = new Date(Date.UTC(year, 2, 0)).getUTCDate();
    const due = `${year}-02-${Math.min(day, february)}`;
    let title = "月報";
    // 1月分を何度完了しても、2月分は同じ1件で、明示した編集だけが残る。
    const pair = (status: string) => ({
      status,
      title,
      due,
      same: true,
      pending: "todo",
      count: 2,
    });
    const results = [];
    for (const [i, cycle] of cycles.entries()) {
      results.push(pair("done"));
      if (cycle.editNext) {
        title = `編集${i}`;
        results.push(pair("done"));
      }
      results.push(pair("todo"));
    }
    const march = new Date(Date.UTC(year, 2, day + Number(holiday)));
    results.push({ count: 3, due: march.toISOString().slice(0, 10), title, status: "todo" });
    return results;
  },
  driver({ year, day, holiday, cycles }, observe) {
    withDatabase(() => {
      const calendar = post("/api/calendar/save", {
        id: 0,
        version: 0,
        name: "月報",
        closed: "",
        japan: false,
        holidays: [],
        open: [],
      });
      const first = post("/api/save", {
        kind: "issue",
        title: "月報",
        status: "todo",
        recurrence: `monthly;adjust=next;calendar=${calendar.id}`,
        due: `${year}-01-${day}`,
      });
      let nextID: number | undefined;
      function snapshot(label: string) {
        const rows = post("/api/list", { kind: "issue" });
        const original = rows.find((row) => row.id === first.id)!;
        const next = rows.find((row) => row.id !== first.id)!;
        nextID ??= next.id;
        observe(label, {
          status: original.status,
          title: next.title,
          due: next.due,
          same: nextID === next.id,
          pending: next.status,
          count: rows.length,
        });
        return { original, next };
      }
      let current = first;
      for (const [i, cycle] of cycles.entries()) {
        const change = { id: current.id, version: current.version, status: "done" } as const;
        if (cycle.complete === "move") post("/api/move", change);
        else if (cycle.complete === "save") post("/api/save", { ...current, ...change });
        else post("/api/update", change);
        const previous = cycles[i - 1];
        const { original, next } = snapshot(
          previous?.editNext && previous.undo ? recompleted : `完了 ${i}`,
        );
        if (cycle.editNext) {
          post("/api/update", { id: next.id, version: next.version, title: `編集${i}` });
          snapshot(`次回分を編集 ${i}`);
        }
        if (i === 0 && holiday) {
          post("/api/calendar/save", { ...calendar, holidays: [next.due!, `${year}-03-${day}`] });
        }
        if (cycle.undo) post("/api/undo", { id: latestChange(first.id) });
        else post("/api/update", { id: first.id, version: original.version, status: "todo" });
        current = snapshot(`再開 ${i}`).original;
      }
      const [second] = post("/api/list", { id: nextID });
      post("/api/update", { id: second.id, version: second.version, status: "done" });
      const rows = post("/api/list", {});
      const third = rows.find((row) => row.id !== first.id && row.id !== nextID)!;
      observe("2月分を完了", {
        count: rows.length,
        due: third.due,
        title: third.title,
        status: third.status,
      });
    });
  },
  check,
  calibrations: [
    fault("次回分が重複", (row: { count: number }) => ({ ...row, count: row.count + 1 })),
    {
      name: "再完了で次回分のタイトルが元に戻る",
      law: "操作後の状態",
      history: { constructed: recompleted },
      corrupt(trace) {
        return trace.map((entry) =>
          entry.checkpoint === recompleted
            ? { ...entry, value: { ...(entry.value as object), title: "月報" } }
            : entry,
        );
      },
    },
  ],
});
