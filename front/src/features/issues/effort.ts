import type { Assignment } from "../../generated/bindings";
export function totalHours(rows: Assignment[]) {
  return Number(rows.reduce((sum, r) => sum + (r.actual_hours ?? 0), 0).toFixed(8));
}
