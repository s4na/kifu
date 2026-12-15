import type {
  Comment,
  TodoCheck,
  Move,
  AppConfig,
  Item,
  Filter,
  Archive,
} from "../generated/bindings";

export class ConflictError extends Error {}

export type ItemIdentity = Pick<Item, "id" | "version"> | { id?: never; version?: never };
export type SaveItem = Omit<
  Item,
  "id" | "version" | "board_order" | "created_at" | "completed_at" | "archived_at"
> &
  ItemIdentity;
export function api(path: "comments", body: { item_id: number }): Promise<{ comments: Comment[] }>;
export function api(path: "comment", body: Omit<Comment, "id" | "created_at">): Promise<Comment>;
export function api(path: "check", body: TodoCheck): Promise<TodoCheck>;
export function api(path: "move", body: Move): Promise<Move>;
export function api(path: "config"): Promise<AppConfig>;
export function api(path: "list", body: Filter): Promise<Item[]>;
export function api(path: "save", body: SaveItem): Promise<Item>;
export function api(path: "archive", body: Archive): Promise<Archive>;
export function api(path: "save" | "archive", body: SaveItem | Archive): Promise<Item | Archive>;
export async function api(path: string, body?: unknown) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (res.status === 409) throw new ConflictError(await res.text());
  if (!res.ok) throw Error(await res.text());
  return res.json();
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
