import type { Item } from "../../generated/bindings";
import { today } from "../sprints/calendar.ts";

export const periods = {
  "2w": { label: "2週間", months: 0, unit: "日別" },
  "1m": { label: "1か月", months: 1, unit: "日別" },
  "3m": { label: "3か月", months: 3, unit: "週別" },
  "6m": { label: "6か月", months: 6, unit: "週別" },
  "1y": { label: "1年", months: 12, unit: "月別" },
} as const;
export type Period = keyof typeof periods;

const dayMs = 86400000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
// Shift from the original end date each time, clamping to the last day of shorter months.
function monthsBefore(end: Date, months: number) {
  const year = end.getUTCFullYear(),
    month = end.getUTCMonth() - months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(end.getUTCDate(), last));
}

export type Completion = Pick<Item, "id" | "kind" | "status" | "completed_at">;
export type PaceData = ReturnType<typeof completionPace>;
export function completionPace(items: Completion[], date: string, period: Period = "2w") {
  const { months, unit } = periods[period];
  const end = new Date(date);
  const until = end.getTime() + dayMs;
  const start = months ? monthsBefore(end, months) + dayMs : until - 14 * dayMs;
  const length = (until - start) / dayMs;
  const priorStart = iso(start - length * dayMs);
  const first = iso(start);
  const buckets: { start: string; end: string; items: Completion[] }[] = [];
  const byDay = new Map<string, Completion[]>();
  // Align full weeks and months with today. Only the oldest week may be shorter.
  for (let right = until; right > start;) {
    const left =
      unit === "月別"
        ? monthsBefore(end, buckets.length + 1) + dayMs
        : Math.max(start, right - (unit === "週別" ? 7 : 1) * dayMs);
    const rows: Completion[] = [];
    buckets.unshift({ start: iso(left), end: iso(right - dayMs), items: rows });
    for (let t = left; t < right; t += dayMs) byDay.set(iso(t), rows);
    right = left;
  }
  let recent = 0,
    previous = 0;
  for (const item of items) {
    if (item.kind !== "issue" || item.status !== "done" || !item.completed_at) continue;
    const at = new Date(item.completed_at);
    if (Number.isNaN(at.getTime())) continue;
    const day = today(at);
    if (day < priorStart || day > date) continue;
    if (day < first) previous++;
    else {
      byDay.get(day)!.push(item);
      recent++;
    }
  }
  const average = recent / length;
  return {
    buckets,
    length,
    recent,
    previous,
    average: average > 0 && average < 0.1 ? average.toPrecision(1) : average.toFixed(1),
    peak: Math.max(1, ...buckets.map((row) => row.items.length)),
  };
}
