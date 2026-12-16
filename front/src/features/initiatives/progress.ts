import type { Item } from "../../generated/bindings";

export function projectProgress(items: Item[], initiativeId: number) {
  const children = new Map<number, Item[]>();
  for (const row of items) {
    if (row.kind !== "issue" || !row.parent_id) continue;
    const group = children.get(row.parent_id) ?? [];
    group.push(row);
    children.set(row.parent_id, group);
  }
  return items
    .filter((i) => i.kind === "project" && !i.archived_at && i.parent_id === initiativeId)
    .map((project) => {
      let total = 0,
        done = 0;
      const stack = [project.id];
      while (stack.length) {
        const parent = stack.pop()!;
        for (const child of children.get(parent) ?? []) {
          // Archiving an issue leaves its children active.
          stack.push(child.id);
          if (child.archived_at) continue;
          total++;
          if (child.status === "done") done++;
        }
      }
      return { project, total, done };
    });
}
