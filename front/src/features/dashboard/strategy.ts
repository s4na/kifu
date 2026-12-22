import type { Item } from "../../generated/bindings";
import { tree } from "../issues/tree.ts";
import { deadline } from "./priorities.ts";

export const levels = ["initiative", "project", "issue"] as const;
export type Level = (typeof levels)[number];

export function summarize(items: Item[], today: string) {
  const summaries = new Map<number, Summary>(
    items.map((item) => [
      item.id,
      {
        item,
        display: item,
        total: 0,
        done: 0,
        late: 0,
        working: 0,
        start: "",
        end: "",
      },
    ]),
  );
  // Visit children first. Archived nodes still connect their active descendants.
  for (const { item } of tree(items).reverse()) {
    const row = summaries.get(item.id)!;
    if (!item.archived_at) {
      if (item.planned_start && item.planned_end) {
        row.start = item.planned_start;
        row.end = item.planned_end;
      } else if (row.start) {
        row.display = { ...item, planned_start: row.start, planned_end: row.end };
      }
      if (item.kind === "issue") {
        row.total++;
        if (item.status === "done") row.done++;
        else {
          const due = deadline(item);
          if (due && due < today) row.late++;
          if (item.status === "in_progress" && (!item.resume_date || item.resume_date <= today))
            row.working++;
        }
        // A milestone contributes a date to the parent, not a plan on the issue itself.
        if (!row.start) {
          const dates = [item.due, item.release_date, item.resume_date].filter(Boolean).sort();
          row.start = dates[0] ?? "";
          row.end = dates.at(-1) ?? "";
        }
      }
    }
    const parent = summaries.get(item.parent_id ?? 0);
    if (!parent) continue;
    parent.total += row.total;
    parent.done += row.done;
    parent.late += row.late;
    parent.working += row.working;
    if (row.start && (!parent.start || row.start < parent.start)) parent.start = row.start;
    if (row.end > parent.end) parent.end = row.end;
  }
  return summaries;
}

export type Summary = {
  item: Item;
  display: Item;
  total: number;
  done: number;
  working: number;
  late: number;
  start: string;
  end: string;
};

export function sections(rows: Summary[], today: string) {
  const attention: Summary[] = [],
    active: Summary[] = [],
    future: Summary[] = [],
    unscheduled: Summary[] = [],
    complete: Summary[] = [];
  for (const row of rows) {
    const { start, end, total, done, late, working } = row;
    if (total && total === done) complete.push(row);
    else if (late || (end && end < today)) attention.push(row);
    else if (working || (start && start <= today)) active.push(row);
    else if (start) future.push(row);
    else unscheduled.push(row);
  }
  const byEnd = (a: Summary, b: Summary) =>
    b.late - a.late || (a.end || "9999").localeCompare(b.end || "9999") || a.item.id - b.item.id;
  return [
    { title: "要確認", rows: attention.sort(byEnd) },
    { title: "進行中・今日の予定", rows: active.sort(byEnd) },
    {
      title: "今後の予定",
      rows: future.sort((a, b) => a.start.localeCompare(b.start) || byEnd(a, b)),
    },
    { title: "日程未定", rows: unscheduled },
    { title: "配下のイシューがすべて完了", rows: complete },
  ].filter((group) => group.rows.length);
}

export function ancestors(issue: Item, summaries: Map<number, Summary>) {
  const parents: Item[] = [];
  let parent = summaries.get(issue.parent_id ?? 0)?.item;
  const seen = new Set([issue.id]);
  while (parent && !seen.has(parent.id)) {
    seen.add(parent.id);
    if (!parent.archived_at) parents.push(parent);
    parent = summaries.get(parent.parent_id ?? 0)?.item;
  }
  return parents;
}

export function issuePath(issue: Item, summaries: Map<number, Summary>) {
  return ancestors(issue, summaries)
    .filter((parent) => parent.kind === "project" || parent.kind === "issue")
    .reverse()
    .map((parent) => parent.title)
    .join(" › ");
}

export function todayContext(issues: Item[], summaries: Map<number, Summary>) {
  const projects = new Map<number, Item>();
  const initiatives = new Map<number, Item>();
  for (const issue of issues) {
    for (const parent of ancestors(issue, summaries)) {
      if (parent.kind === "project") projects.set(parent.id, parent);
      if (parent.kind === "initiative") initiatives.set(parent.id, parent);
    }
  }
  return { projects: [...projects.values()], initiatives: [...initiatives.values()] };
}
