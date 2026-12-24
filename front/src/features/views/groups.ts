import { statuses } from "../../app/items";
import type { Item } from "../../generated/bindings";

export function statusGroups(rows: Item[], grouped: boolean) {
  if (!grouped) return [{ title: "", rows }];
  return Object.entries(statuses)
    .map(([status, title]) => ({
      title,
      rows: rows.filter((i) => (i.status || "backlog") === status),
    }))
    .filter((group) => group.rows.length);
}
