import { createSignal } from "solid-js";
import type { Item } from "../../generated/bindings";
import type { Paging } from "../../app/listing";

// Navigation already contains all summaries. Only mount the visible prefix.
export function createRange(rows: () => Item[], step: number, key?: string, selected?: number) {
  let initial = step;
  if (key) {
    try {
      initial = Math.max(step, Number(sessionStorage.getItem(key)) || 0);
    } catch {
      // Storage is optional.
    }
  }
  const [limit, setLimit] = createSignal(initial);
  const end = () =>
    Math.max(limit(), selected ? rows().findIndex((i) => i.id === selected) + 1 : 0);
  const paging: Paging = {
    next: () => rows()[end()]?.id ?? 0,
    busy: () => false,
    failed: () => false,
    async more() {
      const next = end() + step;
      setLimit(next);
      if (key) {
        try {
          sessionStorage.setItem(key, String(next));
        } catch {
          // Continue in memory.
        }
      }
    },
  };
  return { visible: () => rows().slice(0, end()), paging };
}
