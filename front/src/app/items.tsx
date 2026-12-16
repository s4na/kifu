export const statuses = {
  backlog: "いつかやる",
  todo: "やる",
  in_progress: "やってる",
  waiting: "まってる",
  done: "完了",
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
