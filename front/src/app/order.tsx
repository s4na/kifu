import { createMemo } from "solid-js";
import { Action } from "../design/ui";
import type { Item } from "../generated/bindings";
import type { Workspace } from "./workspace";

type Position = { parent: number; index: number; up?: number; down?: number };
type RowEvent = DragEvent & { currentTarget: HTMLElement };

export function createOrderActions(
  rows: () => Item[],
  workspace: Pick<Workspace, "reorder" | "reordering">,
  scope: string,
) {
  // A filtered-out parent leaves a root, as in the server's tree traversal.
  const neighbors = createMemo(() => {
    const links = new Map<number, Position>();
    const last = new Map<number, number>();
    for (const row of rows()) {
      const parent =
        row.kind === "issue" && row.parent_id && links.has(row.parent_id) ? row.parent_id : 0;
      const up = last.get(parent);
      if (up) links.get(up)!.down = row.id;
      links.set(row.id, { up, parent, index: links.size });
      last.set(parent, row.id);
    }
    return links;
  });
  function move(id: number, target?: number) {
    const from = neighbors().get(id),
      to = target && neighbors().get(target);
    if (!target || !from || !to || id === target || from.parent !== to.parent) return;
    return { scope, id, target, after: from.index < to.index };
  }
  let dragged = 0;
  let marker: HTMLElement | undefined;
  function clearMarker() {
    marker?.removeAttribute("data-insert");
    marker = undefined;
  }
  function clear() {
    dragged = 0;
    clearMarker();
  }
  function drag(item: Item) {
    return {
      draggable: "true" as const,
      onDragStart(e: RowEvent) {
        if (workspace.reordering() || !e.dataTransfer) {
          e.preventDefault();
          return;
        }
        dragged = item.id;
        e.dataTransfer.clearData();
        e.dataTransfer.setData("text/plain", String(item.id));
        e.dataTransfer.effectAllowed = "move";
      },
      onDragEnd: clear,
      onDragOver(e: RowEvent) {
        clearMarker();
        const request = move(dragged, item.id);
        if (!request) return;
        e.preventDefault();
        marker = e.currentTarget;
        marker.dataset.insert = request.after ? "after" : "before";
      },
      onDragLeave(e: RowEvent) {
        if (marker === e.currentTarget && !marker.contains(e.relatedTarget as Node | null))
          clearMarker();
      },
      onDrop(e: RowEvent) {
        if (!dragged) return;
        e.preventDefault();
        const request = move(dragged, item.id);
        clear();
        if (request) void workspace.reorder(request);
      },
    };
  }
  function buttons(item: Item) {
    const up = () => neighbors().get(item.id)?.up;
    const down = () => neighbors().get(item.id)?.down;
    function shift(target?: number) {
      const request = move(item.id, target);
      if (request) void workspace.reorder(request);
    }
    return (
      <>
        <Action
          label={item.title + " を上へ移動"}
          disabled={workspace.reordering() || !up()}
          onClick={() => shift(up())}
        >
          ↑
        </Action>
        <Action
          label={item.title + " を下へ移動"}
          disabled={workspace.reordering() || !down()}
          onClick={() => shift(down())}
        >
          ↓
        </Action>
      </>
    );
  }
  return { drag, buttons };
}
