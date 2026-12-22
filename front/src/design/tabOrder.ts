import { createSignal } from "solid-js";

export function createTabOrder(storageKey: string, keys: () => string[]) {
  function load(): string[] {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved)) return saved.filter((key) => typeof key === "string");
    } catch {
      // Ordering still works on this page when storage is unavailable.
    }
    return [];
  }
  const [saved, setSaved] = createSignal(load());
  function ordered() {
    const available = new Set(keys());
    const known = saved().filter((key) => available.delete(key));
    return [...known, ...available];
  }

  function move(key: string, index: number, list: HTMLElement) {
    const next = ordered();
    const from = next.indexOf(key);
    if (from < 0 || index < 0 || index >= next.length || from === index) return;
    next.splice(from, 1);
    next.splice(index, 0, key);
    setSaved(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep the in-memory order.
    }
    requestAnimationFrame(() => {
      const tab = list.querySelectorAll<HTMLElement>('[role="tab"]')[index];
      tab?.focus({ preventScroll: true });
      tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }

  let source: HTMLElement | undefined;
  let marker: HTMLElement | undefined;
  function clear() {
    source?.removeAttribute("data-dragging");
    marker?.removeAttribute("data-drop");
    source = marker = undefined;
  }
  type Drag = DragEvent & { currentTarget: HTMLElement };
  function position(e: Drag) {
    const list = e.currentTarget;
    const rect = list.getBoundingClientRect();
    if (e.clientX < rect.left + 24) list.scrollLeft -= 20;
    if (e.clientX > rect.right - 24) list.scrollLeft += 20;
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'));
    const from = tabs.indexOf(source!);
    marker?.removeAttribute("data-drop");
    if (from < 0) return -1;
    const origin = source!.getBoundingClientRect().left;
    const others = tabs.filter((tab) => tab !== source);
    const index = others.filter((tab) => {
      const box = tab.getBoundingClientRect();
      // At the midpoint, take the hovered tab's position in either direction.
      const middle = box.left + box.width / 2;
      return e.clientX > middle + (box.left > origin ? -1 : 1);
    }).length;
    if (from !== index) {
      marker = others[index] ?? others[index - 1];
      marker.dataset.drop = others[index] ? "before" : "after";
    }
    return index;
  }

  return {
    ordered,
    start(e: Drag) {
      if (!e.dataTransfer) return;
      source = e.currentTarget;
      source.dataset.dragging = "";
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/x-kifu-tab", "move");
    },
    clear,
    over(e: Drag) {
      if (!source) return;
      e.preventDefault();
      position(e);
    },
    leave(e: Drag) {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        marker?.removeAttribute("data-drop");
    },
    drop(e: Drag) {
      if (!source) return;
      e.preventDefault();
      const key = source.dataset.tabKey!;
      const index = position(e);
      clear();
      move(key, index, e.currentTarget);
    },
    keyboard(e: KeyboardEvent & { currentTarget: HTMLElement }) {
      if (!e.altKey || !e.shiftKey || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const key = e.currentTarget.dataset.tabKey!;
      move(
        key,
        ordered().indexOf(key) + (e.key === "ArrowLeft" ? -1 : 1),
        e.currentTarget.parentElement!,
      );
    },
  };
}
