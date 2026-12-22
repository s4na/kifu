export const statuses = {
  backlog: "いつかやる",
  todo: "やる",
  in_progress: "やってる",
  waiting: "まってる",
  done: "完了",
};
export { modes } from "../features/views/names";
export const kinds = {
  initiative: "目標",
  project: "プロジェクト",
  issue: "イシュー",
  view: "ビュー",
};
export function itemLabel(kind: string, id?: number) {
  const label = kinds[kind as keyof typeof kinds];
  return kind === "issue" && id ? label + " #" + id : label;
}
export const options = (obj: Record<string, string>) =>
  Object.entries(obj).map(([value, name]) => <option value={value}>{name}</option>);
