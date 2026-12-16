import type { Assignment } from "../../generated/bindings";
export function totalHours(rows: Assignment[]) {
  return Number(rows.reduce((sum, r) => sum + r.hours, 0).toFixed(8));
}
export function breakdown(rows: Assignment[]) {
  return rows.map((r) => r.user + " " + r.hours + "h").join(" · ");
}
