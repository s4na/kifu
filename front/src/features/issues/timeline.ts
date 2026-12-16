const day = 86400000;
export function shift(date: string, days: number) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}
export function offset(start: string, date: string) {
  return (Date.parse(date) - Date.parse(start)) / day;
}
export function interval(start: string, count: number, from?: string, to?: string) {
  if (!from || !to) return;
  const first = Math.max(0, offset(start, from));
  const last = Math.min(count - 1, offset(start, to));
  if (last < first) return;
  return { left: (first / count) * 100 + "%", width: ((last - first + 1) / count) * 100 + "%" };
}
