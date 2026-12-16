import type { Item } from "../../generated/bindings";
import { today } from "../sprints/calendar.ts";

export function completionPace(items: Item[], end: string) {
  // Step through calendar dates, independent of local daylight saving changes.
  const days = Array.from({ length: 14 }, (_, n) => {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() + n - 13);
    return { day: date.toISOString().slice(0, 10), items: [] as Item[] };
  });
  const buckets = new Map(days.map((row) => [row.day, row.items]));
  for (const item of items) {
    if (item.kind !== "issue" || item.status !== "done" || !item.completed_at) continue;
    const at = new Date(item.completed_at);
    if (!Number.isNaN(at.getTime())) buckets.get(today(at))?.push(item);
  }
  const sum = (rows: typeof days) => rows.reduce((total, row) => total + row.items.length, 0);
  const recent = sum(days.slice(7));
  const previous = sum(days.slice(0, 7));
  return {
    days,
    recent,
    previous,
    average: (recent / 7).toFixed(1),
    peak: Math.max(1, ...days.map((row) => row.items.length)),
  };
}
