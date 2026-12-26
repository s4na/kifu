import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { completionPace, periods, type Period } from "../../src/features/dashboard/completion";
import { check, fault, histories } from "./history";

const entry = fc.record({
  ago: fc.integer({ min: -1, max: 732 }),
  state: fc.constantFrom("done", "archived", "reopened", "project", "invalid"),
});
const firstDay = "集計初日と前日の完了を別々の期間に集計";

// 「同じ日」が存在しない場合は、前月の末日に戻す。
function daysSince(date: string, months: number) {
  const earlier = new Date(date);
  const day = earlier.getUTCDate();
  earlier.setUTCMonth(earlier.getUTCMonth() - months);
  if (earlier.getUTCDate() !== day) earlier.setUTCDate(0);
  return (Date.parse(date) - earlier.getTime()) / 86400000;
}

function ranges(date: string, period: Period) {
  if (period === "1y") return Array.from({ length: 12 }, (_, i) => daysSince(date, i + 1));
  const length = period === "2w" ? 14 : daysSince(date, Number.parseInt(period));
  const size = period === "2w" || period === "1m" ? 1 : 7;
  return Array.from({ length: Math.ceil(length / size) }, (_, i) =>
    Math.min((i + 1) * size, length),
  );
}

oracleProperty({
  id: "completion-pace",
  owns: ["src/features/dashboard/completion.ts"],
  law: {
    statement:
      "完了したイシューを現地の完了日で1回だけ数える。アーカイブ済みを含め、再開分は除く。",
    authority: "docs/usage.md#完了ペース",
    limits:
      "画面の期間名と単位、日・週・月の内訳、直前の同じ日数の件数、グラフの高さと1日平均を確認する。",
  },
  histories: histories(
    fc.record({
      date: fc.constantFrom("2026-01-01", "2027-02-28", "2028-02-29", "2028-03-31", "2028-12-31"),
      period: fc.constantFrom("2w", "1m", "3m", "6m", "1y"),
      entries: fc.array(entry, { minLength: 1, maxLength: 30 }),
    }),
    {
      date: "2028-03-31",
      period: "1y",
      entries: [
        { ago: 0, state: "archived" },
        { ago: 31, state: "done" },
        { ago: 365, state: "done" },
        { ago: 366, state: "done" },
        { ago: 731, state: "done" },
        { ago: 732, state: "done" },
        { ago: 0, state: "reopened" },
      ],
    },
    {
      name: "集計初日と前日に完了",
      enters: [firstDay],
      build({ date, period, entries }) {
        const length = ranges(date, period).at(-1)!;
        return {
          date,
          period,
          entries: [
            { ago: length - 1, state: "done" },
            { ago: length, state: "done" },
            ...entries.slice(0, 28),
          ],
        };
      },
    },
    120,
  ),
  model({ date, period, entries }) {
    const boundaries = ranges(date, period);
    const length = boundaries.at(-1)!;
    const dateAt = (ago: number) =>
      new Date(Date.parse(date) - ago * 86400000).toISOString().slice(0, 10);
    const buckets = boundaries.map((days, i) => ({
      start: dateAt(days - 1),
      end: dateAt(boundaries[i - 1] ?? 0),
      ids: [] as number[],
    }));
    let recent = 0,
      previous = 0;
    entries.forEach(({ ago, state }, i) => {
      if (ago < 0 || (state !== "done" && state !== "archived")) return;
      const index = boundaries.findIndex((days) => ago < days);
      if (index >= 0) {
        buckets[index].ids.push(i + 1);
        recent++;
      } else if (ago < 2 * length) previous++;
    });
    const peak = buckets.reduce((max, b) => Math.max(max, b.ids.length), 1);
    const average =
      recent === 0 || recent * 10 >= length
        ? (recent / length).toFixed(1)
        : (recent / length).toPrecision(1);
    const label =
      period === "2w" ? "2週間" : period === "1y" ? "1年" : `${Number.parseInt(period)}か月`;
    const unit = length >= 365 ? "月別" : length > 31 ? "週別" : "日別";
    return [{ label, unit, length, recent, previous, peak, average, buckets: buckets.reverse() }];
  },
  reached({ entries }, _, [{ length }]) {
    const completed = (daysAgo: number) =>
      entries.some(
        ({ state, ago }) => ago === daysAgo && (state === "done" || state === "archived"),
      );
    return completed(length - 1) && completed(length) ? [firstDay] : [];
  },
  driver({ date, period, entries }, observe) {
    const items = entries.map(({ ago, state }, i) => {
      const day = new Date(Date.parse(date) - ago * 86400000).toISOString().slice(0, 10);
      return {
        id: i + 1,
        kind: state === "project" ? "project" : "issue",
        status: state === "reopened" ? "todo" : "done",
        archived_at: state === "archived" ? day : undefined,
        completed_at: state === "invalid" ? "invalid" : new Date(day + "T00:10:00").toISOString(),
      } as const;
    });
    try {
      const { label, unit } = periods[period];
      const { length, recent, previous, average, peak, buckets } = completionPace(
        items,
        date,
        period,
      );
      observe(period, {
        label,
        unit,
        length,
        recent,
        previous,
        peak,
        average,
        buckets: buckets.map(({ start, end, items }) => ({
          start,
          end,
          ids: items.map((x) => x.id).sort((a, b) => a - b),
        })),
      });
    } catch (error) {
      observe(period, { error: String(error) });
    }
  },
  check,
  calibrations: [
    fault("再開したイシューも加算", (row: { recent: number }) => ({
      ...row,
      recent: row.recent + 1,
    })),
  ],
});
