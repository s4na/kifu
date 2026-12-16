import { totalHours } from "./effort.ts";
import type { Item } from "../../generated/bindings";

export const columns = [
  ["id", "ID"],
  ["title", "タイトル"],
  ["status", "ステータス"],
  ["todos", "Todo"],
  ["tags", "タグ"],
  ["assignments", "担当者"],
  ["hours", "工数"],
  ["due", "期限"],
] as const;
export type Column = (typeof columns)[number][0];
export type Sort = { column: Column; direction: "ascending" | "descending" };

export function nextSort(current: Sort | undefined, column: Column): Sort | undefined {
  if (current?.column !== column) return { column, direction: "ascending" };
  if (current.direction === "ascending") return { column, direction: "descending" };
}

const collator = new Intl.Collator("ja", { numeric: true });
export function sortedIssues(rows: Item[], sort: Sort, statuses: string[]) {
  function key(item: Item) {
    switch (sort.column) {
      case "id":
        return item.id;
      case "title":
        return item.title;
      case "status":
        return item.status ? statuses.indexOf(item.status) : undefined;
      case "todos":
        return item.todos?.length
          ? item.todos.filter((t) => t.done).length / item.todos.length
          : undefined;
      case "tags":
        return item.tags?.join(", ") || undefined;
      case "assignments":
        return item.assignments?.map((r) => r.user).join(", ") || undefined;
      case "hours":
        return item.assignments?.length ? totalHours(item.assignments) : undefined;
      case "due":
        return item.due || undefined;
    }
  }
  const keys = new Map(rows.map((row) => [row.id, key(row)]));
  return rows.toSorted((a, b) => {
    const x = keys.get(a.id),
      y = keys.get(b.id);
    if (x === undefined || y === undefined)
      return Number(x === undefined) - Number(y === undefined);
    const diff =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : collator.compare(String(x), String(y));
    return sort.direction === "ascending" ? diff : -diff;
  });
}
