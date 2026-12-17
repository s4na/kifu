import type { Calendar } from "../../generated/bindings";

export type Exception = "open" | "holidays";
export function localDate(d: Date) {
  return [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function monthDays(month: string) {
  const first = new Date(month + "-01T00:00:00Z");
  const length = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return {
    offset: (first.getUTCDay() + 6) % 7,
    dates: Array.from({ length }, (_, i) => month + "-" + String(i + 1).padStart(2, "0")),
  };
}

function adjacent(day: string, delta: number) {
  const d = new Date(day);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function bounds(span: string) {
  const [start, end = start] = span.split("..");
  return { start, end };
}

export function exceptionOn(c: Calendar, date: string): Exception | undefined {
  return (["open", "holidays"] as const).find((key) =>
    c[key]?.some((span) => {
      const { start, end } = bounds(span);
      return start <= date && date <= end;
    }),
  );
}

// Keep existing ranges outside the edit, including both sides of a single-day change.
export function setRange(c: Calendar, start: string, end: string, kind?: Exception) {
  const span = (a: string, b: string) => (a === b ? a : a + ".." + b);
  function update(key: Exception) {
    const result: string[] = [];
    for (const value of c[key] ?? []) {
      const { start: a, end: b } = bounds(value);
      if (b < start || a > end) {
        result.push(value);
        continue;
      }
      if (a < start) result.push(span(a, adjacent(start, -1)));
      if (b > end) result.push(span(adjacent(end, 1), b));
    }
    if (kind === key) result.push(span(start, end));
    return result.sort();
  }
  return { holidays: update("holidays"), open: update("open") };
}
