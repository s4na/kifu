import type { Item } from "../../generated/bindings";
export function tree(rows: Item[]) {
  const ids = new Set(rows.map((i) => i.id)),
    children = new Map<number, Item[]>();
  for (const item of rows) {
    const key = item.parent_id && ids.has(item.parent_id) ? item.parent_id : 0;
    if (!children.has(key)) children.set(key, []);
    children.get(key)!.push(item);
  }
  function branch(id: number, depth: number): { item: Item; depth: number }[] {
    return (children.get(id) || []).flatMap((item) => [
      { item, depth },
      ...branch(item.id, depth + 1),
    ]);
  }
  return branch(0, 0);
}
