import { createMemo } from "solid-js";
import { Action } from "../design/ui";
import type { Item } from "../generated/bindings";
import type { Workspace } from "./workspace";

// Only visible issue parents define groups. Filtered-out parents leave roots,
// just as in the server's tree traversal.
export function createOrderActions(
  rows: () => Item[],
  workspace: Pick<Workspace, "swap" | "swapping">,
) {
  const neighbors = createMemo(() => {
    const links = new Map<number, { up?: number; down?: number }>();
    const last = new Map<number, number>();
    for (const row of rows()) {
      const parent =
        row.kind === "issue" && row.parent_id && links.has(row.parent_id) ? row.parent_id : 0;
      const up = last.get(parent);
      if (up) links.get(up)!.down = row.id;
      links.set(row.id, { up });
      last.set(parent, row.id);
    }
    return links;
  });
  return (item: Item) => {
    const up = () => neighbors().get(item.id)?.up;
    const down = () => neighbors().get(item.id)?.down;
    return (
      <>
        <Action
          label={item.title + " を上へ移動"}
          disabled={workspace.swapping() || !up()}
          onClick={() => workspace.swap(up()!, item.id)}
        >
          ↑
        </Action>
        <Action
          label={item.title + " を下へ移動"}
          disabled={workspace.swapping() || !down()}
          onClick={() => workspace.swap(item.id, down()!)}
        >
          ↓
        </Action>
      </>
    );
  };
}
