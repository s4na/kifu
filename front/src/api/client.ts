import createClient from "openapi-fetch";
import type { Item, paths, SaveItem } from "../generated/bindings";

export const api = createClient<paths>();
export class ConflictError extends Error {}

export function unwrap<T>(result: { data?: T; response: Response; error?: string }): T {
  if (result.data !== undefined) return result.data;
  if (result.response.status === 409) throw new ConflictError(result.error);
  throw new Error(result.error);
}

// Editors and inline updates both start from a complete item.
export function save(item: SaveItem & Partial<Item>) {
  const {
    board_order: _order,
    created_at: _created,
    completed_at: _completed,
    archived_at: _archived,
    ...body
  } = item;
  return api.POST("/api/save", { body }).then(unwrap);
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
