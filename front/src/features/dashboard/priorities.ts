import type { Item } from "../../generated/bindings";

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
