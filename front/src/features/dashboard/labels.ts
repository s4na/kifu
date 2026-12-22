import { priorities as priorityLabels } from "../../app/items";
import type { Item } from "../../generated/bindings";
import { weekdays } from "../calendar/rule";
import { offset } from "../issues/timeline";

export function todayColumns(items: Item[], reviews?: boolean, hideStatus = reviews) {
  return [
    "イシュー",
    "所属",
    hideStatus ? "" : "ステータス・TODO",
    reviews ? "確認事項" : items.some((item) => item.status !== "done") ? "予定" : "",
  ];
}

export function todoProgress(item: Item) {
  return item.todos?.length
    ? "TODO " + item.todos.filter((t) => t.done).length + "/" + item.todos.length
    : "";
}

export function shortDate(day: string, date: string) {
  if (day === date) return "今日";
  return (day.slice(0, 4) === date.slice(0, 4) ? day.slice(5) : day).replaceAll("-", "/");
}

function releaseDate(day: string, date: string) {
  if (day === date) return "今日";
  if (offset(date, day) === 1) return "明日";
  const weekday = weekdays[new Date(day).getUTCDay()];
  return day.slice(5).replace("-", "/") + "(" + weekday + ")";
}

export function timing(item: Item, date: string, period?: string) {
  const labels: { text: string; late?: boolean }[] = [];
  if (item.priority) labels.push({ text: "優先度 " + priorityLabels[item.priority] });
  if (item.resume_date) labels.push({ text: "再開予定 " + shortDate(item.resume_date, date) });
  if (!item.resume_date && item.planned_start && item.planned_start > date)
    labels.push({ text: "開始 " + shortDate(item.planned_start, date) });
  if (item.due) {
    const late = item.due < date;
    labels.push({ text: (late ? "期限切れ " : "期限 ") + shortDate(item.due, date), late });
  }
  if (item.release_date)
    labels.push({
      text: "リリース " + releaseDate(item.release_date, date),
      late: item.release_date < date,
    });
  if (!labels.length) {
    if (item.planned_start === date) labels.push({ text: "今日から" });
    else if (item.planned_end === date) labels.push({ text: "今日まで" });
  }
  if (period) labels.unshift({ text: period });
  return labels;
}
