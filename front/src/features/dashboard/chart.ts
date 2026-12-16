import type { PaceData } from "./completion";

const width = 420,
  baseline = 110;
export const label = (date: string) => date.slice(5).replace("-", "/");
export function range(row: PaceData["buckets"][number]) {
  return row.start === row.end ? label(row.start) : label(row.start) + "〜" + label(row.end);
}

// Each bar has the same width. Interpolate within partial weeks and months.
export function weeklyLines(data: PaceData) {
  const lines: number[] = [];
  let offset = 0;
  const count = data.buckets.length;
  for (let i = count - 1; i >= 0; i--) {
    const row = data.buckets[i];
    const days = 1 + (Date.parse(row.end) - Date.parse(row.start)) / 86400000;
    for (let n = 7 - (offset % 7); n <= days && offset + n < data.length; n += 7) {
      lines.push(((i + 1 - n / days) * width) / count);
    }
    offset += days;
  }
  return lines;
}

// The image contains only calculated coordinates, dates and counts, never user text.
export function chartSVG(data: PaceData) {
  const { buckets, peak } = data;
  const step = width / buckets.length;
  const ticks = weeklyLines(data)
    .map(
      (x) =>
        `<path d="M${x} ${data.length > 300 ? baseline - 8 : 4}V${baseline + 4}" stroke="#d4d4d0" stroke-dasharray="3 3"/>`,
    )
    .join("");
  const bars = buckets
    .map(({ items }, index) => {
      const count = items.length;
      if (!count) return "";
      const x = (index + 0.5) * step,
        height = Math.max(2, (84 * count) / peak);
      const digits = String(count).length;
      const text =
        digits * 8 <= step ? `<text x="${x}" y="${baseline - height - 6}">${count}</text>` : "";
      return `${text}<rect x="${x - step * 0.32}" y="${baseline - height}" width="${step * 0.64}" height="${height}" rx="2"/>`;
    })
    .join("");
  const mid = Math.floor(buckets.length / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="138" viewBox="0 0 420 138" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#191918">
 ${ticks}${bars}
 <path d="M0 ${baseline}H420" stroke="#d4d4d0"/>
 <g fill="#676765"><text x="0" y="132" text-anchor="start">${label(buckets[0].start)}</text>
 <text x="${mid * step}" y="132">${label(buckets[mid].start)}</text>
 <text x="420" y="132" text-anchor="end">今日</text></g></svg>`;
}
