import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { post, request, withDatabase } from "./api";
import { check, fault, histories } from "./history";

const log = fc.record({
  start: fc.integer({ min: -120, max: 120 }),
  duration: fc.integer({ min: 1, max: 180 }),
});
const adjacent = "月をまたぐ記録との重複を拒否し、隣接する記録を受理";
oracleProperty({
  id: "work-minutes",
  law: {
    statement:
      "月をまたぐ作業は0時で分ける。同じ人の重複する記録は拒否し、どちらの月にも加算しない。",
    authority: "docs/usage.md#カレンダーと作業ログ",
    limits: "月初の前後に1人が登録する作業。割り当て先の変更は含めない。",
  },
  histories: histories(
    fc.record({
      boundary: fc.constantFrom("2027-01-01", "2027-03-01", "2028-03-01", "2028-05-01"),
      logs: fc.array(log, { minLength: 1, maxLength: 6 }),
    }),
    {
      boundary: "2028-03-01",
      logs: [
        { start: -10, duration: 15 },
        { start: -1, duration: 2 },
        { start: 5, duration: 10 },
      ],
    },
    {
      name: "終了の1分前と終了時刻に登録",
      enters: [adjacent],
      build({ boundary, logs }) {
        const end = Math.min(logs[0].duration, 120);
        return {
          boundary,
          logs: [
            { start: -1, duration: end + 1 },
            { start: end - 1, duration: 2 },
            { start: end, duration: 1 },
            ...logs.slice(0, 3),
          ],
        };
      },
    },
  ),
  model({ logs }) {
    // 月初を0分とし、実装の期間計算とは別に、1分ずつ使用済みか調べる。
    const occupied = new Set<number>();
    return logs.map(({ start, duration }) => {
      const minutes = Array.from({ length: duration }, (_, i) => start + i);
      const overlap = minutes.some((minute) => occupied.has(minute));
      if (!overlap) for (const minute of minutes) occupied.add(minute);
      const previous = [...occupied].filter((minute) => minute < 0).length;
      return { status: overlap ? 400 : 200, previous, current: occupied.size - previous };
    });
  },
  reached({ logs }, _, expected) {
    const reached = logs.some(({ start, duration }, i) => {
      const end = start + duration;
      return (
        start < 0 &&
        end > 0 &&
        expected[i].status === 200 &&
        logs[i + 1]?.start === end - 1 &&
        expected[i + 1].status === 400 &&
        logs[i + 2]?.start === end &&
        expected[i + 2].status === 200
      );
    });
    return reached ? [adjacent] : [];
  },
  driver({ boundary, logs }, observe) {
    withDatabase(() => {
      const user = "アオ";
      const time = (offset: number) =>
        new Date(Date.parse(boundary) + offset * 60000).toISOString().slice(0, 16);
      const total = (offset: number) =>
        post("/api/work", { user, month: time(offset).slice(0, 7) }).minutes;
      for (const [i, { start, duration }] of logs.entries()) {
        const { status } = request("/api/work/save", {
          user,
          start: time(start),
          end: time(start + duration),
        });
        observe(`記録 ${i}`, { status, previous: total(-1), current: total(0) });
      }
    });
  },
  check,
  calibrations: [
    fault("0時の1分を二重計上", (row: { previous: number }) => ({
      ...row,
      previous: row.previous + 1,
    })),
  ],
});
