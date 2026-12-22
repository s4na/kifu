import type { SprintSettings } from "../../generated/bindings";

const day = 86400000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
export function today(now = new Date()) {
  return iso(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

// Work in calendar days. The week containing 2020-01-01 anchors the fortnightly cadence.
export function sprintAt(date: string, settings: SprintSettings, offset = 0) {
  const span = settings.weeks * 7 * day;
  const anchor = Date.UTC(2020, 0, 1) - ((3 - settings.start_day + 7) % 7) * day;
  const floor = (time: number) => anchor + Math.floor((time - anchor) / span) * span;
  const start = floor(Date.parse(date)) + offset * span;
  const end = start + span - day;
  const year = new Date(end).getUTCFullYear();
  const number = 1 + (start - floor(Date.UTC(year, 0, 1))) / span;
  return { year, number, start: iso(start), end: iso(end) };
}
export type Sprint = ReturnType<typeof sprintAt>;
export function label(s: Sprint) {
  return (
    s.year +
    "年 Sprint " +
    s.number +
    "　" +
    s.start.slice(5).replace("-", "/") +
    "〜" +
    s.end.slice(5).replace("-", "/")
  );
}
export function choices(date: string, settings: SprintSettings) {
  const radius = Math.ceil(366 / (7 * settings.weeks));
  return Array.from({ length: radius * 2 + 1 }, (_, i) => sprintAt(date, settings, i - radius));
}
