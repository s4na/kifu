import createClient from "openapi-fetch";
import type { Item, ItemUpdate, paths, SaveItem, TodoExtraction } from "../generated/bindings";

export const api = createClient<paths>();
export class ConflictError extends Error {}

export function unwrap<T>(result: { data?: T; response: Response; error?: string }): T {
  if (result.data !== undefined) return result.data;
  if (result.response.status === 409) throw new ConflictError(result.error);
  throw new Error(result.error);
}

export async function loadItem(id: number, signal?: AbortSignal) {
  const [item] = await api
    .POST("/api/list", { body: { id, query: "archived:all" }, signal })
    .then(unwrap);
  if (!item) throw new Error("項目が見つかりません。");
  return item;
}

export function update(body: ItemUpdate) {
  return api.POST("/api/update", { body }).then(unwrap);
}

// Only full editor drafts and new items use the replacement API.
export type Extraction = Omit<TodoExtraction, "parent">;
export function save(item: SaveItem & Partial<Item>, extraction?: Extraction) {
  const {
    board_order: _order,
    updated_at: _updated,
    created_at: _created,
    completed_at: _completed,
    archived_at: _archived,
    archive_reason: _reason,
    effort: _effort,
    ...body
  } = item;
  if (extraction)
    return api.POST("/api/todos/extract", { body: { ...extraction, parent: body } }).then(unwrap);
  return api.POST("/api/save", { body }).then(unwrap);
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function lookup(ids: number[]) {
  const unique = [...new Set(ids)];
  const rows = [];
  for (let i = 0; i < unique.length; i += 500) {
    rows.push(
      ...(await api.POST("/api/lookup", { body: { ids: unique.slice(i, i + 500) } }).then(unwrap)),
    );
  }
  return rows;
}
