import type { Item } from "../../generated/bindings";

import { today } from "../sprints/calendar.ts";

export function deadline(i: Item) {
  if (!i.due) return i.release_date;
  if (!i.release_date) return i.due;
  return i.due < i.release_date ? i.due : i.release_date;
}

export function priorities(items: Item[], date: string) {
  const open = items.filter((i) => i.kind === "issue" && !i.archived_at && i.status !== "done");
  const byDate = (a: Item, b: Item) =>
    (deadline(a) || "9999-12-31").localeCompare(deadline(b) || "9999-12-31") || a.id - b.id;
  const next = (i: Item) => {
    const due = deadline(i);
    const start =
      i.resume_date || (i.planned_start && i.planned_start > date ? i.planned_start : undefined);
    return start && (!due || start < due) ? start : due!;
  };
  const urgent: Item[] = [],
    working: Item[] = [],
    upcoming: Item[] = [],
    unscheduled: Item[] = [];
  for (const item of open) {
    const when = deadline(item);
    if (when && when <= date) urgent.push(item);
    else if (item.resume_date) {
      if (item.resume_date > date) upcoming.push(item);
      else working.push(item);
    } else if (
      item.status === "in_progress" ||
      (item.planned_start &&
        item.planned_end &&
        item.planned_start <= date &&
        item.planned_end >= date)
    )
      working.push(item);
    else if (when || (item.planned_start && item.planned_start > date)) upcoming.push(item);
    else if (item.status === "todo" && !item.planned_start) unscheduled.push(item);
  }
  return {
    unscheduled,
    urgent: urgent.sort(byDate),
    working: working.sort(byDate),
    upcoming: upcoming.sort((a, b) => next(a).localeCompare(next(b)) || byDate(a, b)),
  };
}

export function todayPlan(groups: ReturnType<typeof priorities>, date: string, lastIssue: number) {
  const rows = [...groups.urgent, ...groups.working];
  const active = rows.filter(
    (row) => row.status === "in_progress" && (!row.resume_date || row.resume_date <= date),
  );
  const current = active.find((row) => row.id === lastIssue) ?? active[0];
  return { current, next: rows.filter((row) => row !== current) };
}

const rank: Record<string, number> = { urgent: 1, high: 2, normal: 3, low: 4 };

export function dailyLists(
  items: Item[],
  groups: ReturnType<typeof priorities>,
  date: string,
  pending: (id: number) => number,
) {
  const scheduled = new Set(
    [...groups.urgent, ...groups.working, ...groups.upcoming].map((i) => i.id),
  );
  const candidates = groups.unscheduled
    .filter((i) => !pending(i.id))
    .sort((a, b) => (rank[a.priority ?? ""] ?? 5) - (rank[b.priority ?? ""] ?? 5) || a.id - b.id);
  const waiting = items.filter(
    (i) => i.status === "waiting" && !scheduled.has(i.id) && !pending(i.id),
  );
  const completed = items
    .filter(
      (i) =>
        i.status === "done" &&
        i.completed_at &&
        Number.isFinite(Date.parse(i.completed_at)) &&
        today(new Date(i.completed_at)) === date,
    )
    .sort((a, b) => Date.parse(b.completed_at!) - Date.parse(a.completed_at!) || b.id - a.id);
  return { candidates, waiting, completed };
}
