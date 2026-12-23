import type { ActivityList, Item } from "../../generated/bindings";
import { today } from "../sprints/calendar.ts";
import { ancestors, type Summary } from "./strategy.ts";

type Event = NonNullable<ActivityList["activities"]>[number];
export type Change = Pick<Event, "item_id" | "created_at" | "action" | "to_status" | "fields">;
export function isProgress(change: Change) {
  return (
    !!change.to_status || change.action === "check" || change.fields?.includes("todo_completed")
  );
}
export type Group = "project" | "initiative";

export function progressRows(
  summaries: Map<number, Summary>,
  level: Group,
  days: string[],
  changes: Change[],
) {
  const rows = new Map<
    number,
    { summary: Summary; latest: string; archived: Set<number>; cells: Map<string, Set<Item>> }
  >();
  for (const summary of summaries.values()) {
    if (summary.item.kind === level && !summary.item.archived_at)
      rows.set(summary.item.id, {
        summary,
        latest: "",
        archived: new Set<number>(),
        cells: new Map(),
      });
  }
  function record(item: Item, timestamp: string) {
    const at = new Date(timestamp);
    if (!Number.isFinite(at.getTime())) return;
    const day = today(at);
    if (!days.includes(day)) return;
    const parent = ancestors(item, summaries).find((p) => p.kind === level);
    const row = parent && rows.get(parent.id);
    if (!row) return;
    if (day > row.latest) row.latest = day;
    const cell = row.cells.get(day) ?? new Set<Item>();
    if (item.archived_at) row.archived.add(item.id);
    cell.add(item);
    row.cells.set(day, cell);
  }
  for (const { item } of summaries.values()) {
    if (item.kind === "issue" && item.status === "done" && item.completed_at)
      record(item, item.completed_at);
  }
  for (const change of changes) {
    if (!isProgress(change)) continue;
    const item = summaries.get(change.item_id ?? 0)?.item;
    if (item?.kind === "issue") record(item, change.created_at);
  }
  return [...rows.values()]
    .map(({ summary, latest, cells, archived }) => ({
      summary,
      latest,
      cells,
      total: summary.total + archived.size,
    }))
    .sort((a, b) => b.latest.localeCompare(a.latest) || a.summary.item.id - b.summary.item.id);
}
