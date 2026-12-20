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
  const events = createRowDrag(
    (from: Item, to: Item) => move(from.id, to.id),
    workspace.reorder,
    workspace.reordering,
  );
  function drag(item: Item) {
    return { draggable: "true" as const, ...events(item) };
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

export function createRowDrag<T, R extends { after: boolean }>(
  move: (from: T, to: T) => R | undefined,
  commit: (request: R) => void,
  busy: () => boolean = () => false,
) {
  let dragged: T | undefined;
  let marker: HTMLElement | undefined;
  let source: HTMLElement | undefined;
  function clearMarker() {
    marker?.removeAttribute("data-insert");
    marker = undefined;
  }
  function clear() {
    source?.removeAttribute("data-dragging");
    source = undefined;
    dragged = undefined;
    clearMarker();
  }
  return function drag(item: T) {
    return {
      onDragStart(e: RowEvent) {
        if (e.target instanceof HTMLInputElement) return;
        if (busy() || !e.dataTransfer) {
          e.preventDefault();
          return;
        }
        source = e.currentTarget;
        source.setAttribute("data-dragging", "");
        dragged = item;
        e.dataTransfer.setData("application/x-kifu-row", "move");
        e.dataTransfer.effectAllowed = "move";
      },
      onDragEnd: clear,
      onDragOver(e: RowEvent) {
        if (dragged === undefined) return;
        clearMarker();
        const request = move(dragged, item);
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
        if (dragged === undefined) return;
        e.preventDefault();
        const request = move(dragged, item);
        clear();
        if (request) commit(request);
      },
    };
  };
}
