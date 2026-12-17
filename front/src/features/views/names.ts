import type { Mode } from "../../generated/bindings";

export const modes = {
  list: "リスト",
  kanban: "かんばん",
  schedule: "リリーススケジュール",
  gantt: "ガントチャート",
} satisfies Record<Mode, string>;

export function nextViewTitle(mode: Mode, titles: string[]) {
  // The built-in list is also shown when the newly saved view opens.
  const used = new Set([modes.list, ...titles]);
  const label = modes[mode];
  if (!used.has(label)) return label;
  let n = 2;
  while (used.has(label + n)) n++;
  return label + n;
}
