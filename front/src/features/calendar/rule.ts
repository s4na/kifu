export const units: Record<string, string> = {
  "": "なし",
  daily: "毎日",
  business: "毎営業日",
  weekdays: "平日（月〜金）",
  weekly: "毎週",
  monthly: "毎月",
  yearly: "毎年",
};
export const adjustments: Record<string, string> = {
  "": "そのまま",
  previous: "前営業日に前倒し",
  next: "翌営業日に繰り越し",
  skip: "その回をスキップ",
};
export const weekdays = "日月火水木金土";
export function parseRule(value: string) {
  const [unit, ...parts] = value.split(";");
  return {
    unit,
    fields: Object.fromEntries(parts.map((p) => p.split("="))) as Record<string, string>,
  };
}
export function changeRule(value: string, changes: Record<string, string>) {
  const { unit, fields } = parseRule(value);
  return [
    unit,
    ...Object.entries({ ...fields, ...changes })
      .filter(([, v]) => v)
      .map(([k, v]) => k + "=" + v),
  ].join(";");
}
export function toggleDay(days: string, key: string) {
  return days.includes(key) ? days.replace(key, "") : days + key;
}
export function recurrenceLabel(value: string) {
  const { unit, fields: f } = parseRule(value);
  const suffix: Record<string, string> = {
    daily: "日",
    business: "営業日",
    weekly: "週",
    monthly: "か月",
    yearly: "年",
  };
  const parts = [Number(f.interval) > 1 ? f.interval + suffix[unit] + "ごと" : units[unit]];
  if (f.days)
    parts.push(
      [..."1234560"]
        .filter((d) => f.days.includes(d))
        .map((d) => weekdays[Number(d)])
        .join("・"),
    );
  if (f.day) parts.push((f.month ? f.month + "月" : "") + f.day + "日");
  if (f.last) parts.push("月末");
  if (f.nth)
    parts.push((f.nth[0] === "L" ? "最終" : "第" + f.nth[0]) + weekdays[Number(f.nth[2])] + "曜日");
  if (f.business)
    parts.push(
      f.business === "-1"
        ? "最終営業日"
        : (Number(f.business) < 0 ? "月末から" : "第") +
            Math.abs(Number(f.business)) +
            "営業日" +
            (Number(f.business) < 0 ? "目" : ""),
    );
  if (f.adjust) parts.push(adjustments[f.adjust]);
  return parts.join(" ");
}
