export const statuses = {
  backlog: "いつかやる",
  todo: "やる",
  in_progress: "やってる",
  waiting: "まってる",
  done: "完了",
};
export const priorities: Record<string, string> = {
  "": "未設定",
  urgent: "緊急",
  high: "高",
  normal: "通常",
  low: "低",
};
export const recurrences: Record<string, string> = {
  "": "なし",
  daily: "毎日",
  weekdays: "平日（月〜金）",
  weekly: "毎週",
  monthly: "毎月",
};
export const modes = {
  list: "リスト",
  kanban: "かんばん",
  schedule: "リリーススケジュール",
  gantt: "ガントチャート",
};
export const kinds = {
  initiative: "イニシアチブ",
  project: "プロジェクト",
  issue: "イシュー",
  view: "ビュー",
};
export const options = (obj: Record<string, string>) =>
  Object.entries(obj).map(([value, name]) => <option value={value}>{name}</option>);
