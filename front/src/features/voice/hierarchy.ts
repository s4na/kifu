import { api, ConflictError, loadItem, message, unwrap } from "../../api/client";
import { kinds } from "../../app/items";
import type { Item } from "../../generated/bindings";
import type { Change } from "./call";

export type TreeItem = Pick<Item, "kind" | "title" | "parent_id"> & {
  id?: number;
  version?: number;
  ref?: string;
};
export type Placement = { child: TreeItem; parent?: TreeItem };
export type Branch = { depth: number; label: string };

// New items keep their own identity until the server assigns an ID.
type Key = number | TreeItem;
const key = (item: TreeItem) => item.id ?? item;
export const describe = (item: TreeItem) =>
  kinds[item.kind] + " " + (item.id ?? "新規 " + item.ref) + "　" + item.title;

export async function hierarchy(
  steps: Change[],
  { signal, recheck }: { signal?: AbortSignal; recheck?: boolean } = {},
): Promise<Branch[]> {
  const placements = steps.flatMap((step) => step.placement ?? []);
  if (!placements.some(({ child, parent }) => child.id || parent)) return [];

  const nodes = new Map<Key, TreeItem>();
  const parents = new Map<Key, Key>();
  const moved = new Set<Key>();
  // Only an existing subtree can carry along descendants outside the loaded page.
  if (placements.some(({ child }) => child.id)) {
    const { items } = await api.POST("/api/overview", { body: {}, signal }).then(unwrap);
    for (const item of items) nodes.set(item.id, item);
    for (const { child, parent } of placements) {
      for (const item of [child, parent]) {
        if (item?.id && nodes.get(item.id)?.version !== item.version)
          throw new Error("確認中に親子関係が更新されました。もう一度お試しください。");
      }
    }
  }
  const parentOf = (id: Key) => parents.get(id) ?? nodes.get(id)?.parent_id ?? 0;
  for (const { child, parent } of placements) {
    const id = key(child);
    nodes.set(id, child);
    if (parent?.id && !nodes.has(parent.id))
      nodes.set(parent.id, recheck ? await loadItem(parent.id) : parent);
    parents.set(id, parent ? key(parent) : 0);
    if (!child.id) continue;
    moved.add(id);
    // Validate in write order. Even a temporary cycle would abort a later save.
    const seen = new Set<Key>([id]);
    for (let p = parentOf(id); p; p = parentOf(p)) {
      if (seen.has(p))
        throw new Error("親子関係が循環します。移動先や操作の順番を確認してください。");
      seen.add(p);
    }
  }

  // For creates, load only missing ancestors. Include each shared path once.
  const visible = new Set<Key>();
  for (const id of parents.keys()) {
    for (let p = id; p; p = parentOf(p)) {
      if (visible.has(p)) break;
      if (typeof p === "number" && !nodes.has(p)) nodes.set(p, await loadItem(p, signal));
      visible.add(p);
    }
  }
  for (const step of steps) {
    if (!step.item || !step.newTitle) continue;
    const node = nodes.get(step.item.id);
    if (node) nodes.set(step.item.id, { ...node, title: step.newTitle });
  }

  const children = new Map<Key, Key[]>();
  for (const id of nodes.keys()) {
    const parent = parentOf(id);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(id);
  }
  const rows: Branch[] = [];
  const stack = [{ id: 0 as Key, depth: -1, subtree: false }];
  while (stack.length) {
    const { id, depth, subtree } = stack.pop()!;
    if (id) {
      visible.delete(id);
      rows.push({ depth, label: describe(nodes.get(id)!) });
    }
    const includeChildren = subtree || moved.has(id);
    for (const next of (children.get(id) ?? []).toReversed()) {
      if (includeChildren || visible.has(next))
        stack.push({ id: next, depth: depth + 1, subtree: includeChildren });
    }
  }
  if (visible.size) throw new Error("親子関係を確認できません。");
  return rows;
}

// Editing a descendant does not advance its parent's version.
export class HierarchyError extends ConflictError {}

export async function verifyHierarchy(steps: Change[], preview: Branch[]) {
  if (!steps.some(({ placement }) => placement?.child.id || placement?.parent?.id)) return;
  try {
    const current = await hierarchy(steps, { recheck: true });
    if (JSON.stringify(current) !== JSON.stringify(preview))
      throw new Error("確認中に親子関係が変更されました。もう一度お試しください。");
  } catch (error) {
    throw new HierarchyError(
      "構成の再確認で停止しました。変更は保存されていません。" + message(error),
    );
  }
}
