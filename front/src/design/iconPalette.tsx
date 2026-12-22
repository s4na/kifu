import { render } from "@solidjs/web";
import { Action } from "./ui";
import { groups, recentIcons, rememberIcon } from "./iconGroups";
import { iconQuery, searchIcons, names } from "./iconSearch";
import { lucide } from "./icons";
import styles from "./icons.module.css";

type Field = HTMLTextAreaElement | HTMLInputElement;

// A mirror measures wrapped text without changing selection or scrolling the editor.
function place(menu: HTMLElement, field: Field) {
  const rect = field.getBoundingClientRect();
  const mirror = document.createElement("div");
  const style = getComputedStyle(field);
  Object.assign(mirror.style, {
    position: "fixed",
    visibility: "hidden",
    left: "0",
    top: "0",
    boxSizing: "border-box",
    width: field.clientWidth + "px",
    padding: style.padding,
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    whiteSpace: field instanceof HTMLInputElement ? "pre" : "pre-wrap",
    overflowWrap: "break-word",
  });
  const end = field.selectionEnd ?? 0;
  mirror.textContent = field.value.slice(0, end);
  const caret = document.createElement("span");
  caret.textContent = field.value.slice(end) || ".";
  mirror.append(caret);
  document.body.append(mirror);
  const x = rect.left + caret.offsetLeft - field.scrollLeft;
  const y = rect.top + caret.offsetTop - field.scrollTop;
  const bottom = y + (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5) + 6;
  mirror.remove();
  const view = window.visualViewport;
  const top = view?.offsetTop ?? 0;
  const space = top + (view?.height ?? innerHeight) - bottom - 8;

  const above = space < 350 && y - top > space;
  menu.toggleAttribute("data-compact", (above ? y - top - 14 : space) < 270);
  menu.style.maxHeight = "min(350px," + Math.max(0, above ? y - top - 14 : space) + "px)";
  menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + "px";
  menu.style.top = (above ? y - menu.offsetHeight - 6 : bottom) + "px";
}

let paletteId = 0;
const toggles = new WeakMap<Field, () => void>();

export function IconPicker(props: { label: string }) {
  return (
    <Action
      class={styles.trigger}
      label={props.label + "にアイコンを挿入"}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        const field = e.currentTarget.parentElement?.querySelector<Field>("input,textarea");
        if (field) toggles.get(field)?.();
      }}
    >
      {lucide("face-slightly-smiling")}
    </Action>
  );
}

export function iconPalette(field: Field) {
  const menu = document.createElement("div");
  menu.className = styles.palette;
  menu.popover = "manual";
  const toolbar = document.createElement("div");
  toolbar.className = styles.categories;
  const box = document.createElement("div");
  box.className = styles.search;
  const search = document.createElement("input");
  search.type = "search";
  search.autocomplete = "off";
  search.placeholder = "アイコンを検索";
  search.setAttribute("aria-label", search.placeholder);
  box.append(lucide("search"), search);
  const heading = document.createElement("div");
  heading.className = styles.heading;
  const grid = document.createElement("div");
  grid.id = "icons-" + ++paletteId;
  grid.className = styles.grid;
  grid.setAttribute("role", "listbox");
  grid.setAttribute("aria-label", "アイコン候補");
  const preview = document.createElement("div");
  preview.className = styles.preview;
  menu.append(toolbar, box, heading, grid, preview);

  let range = { start: 0, end: 0 };
  let active = 0;
  let results: string[] = [];
  let dispose: (() => void) | undefined;
  function close() {
    if (!dispose) return;
    const unmount = dispose;
    dispose = undefined;
    unmount();
    menu.remove();
    window.removeEventListener("scroll", scroll, true);
    window.removeEventListener("resize", reposition);
    window.visualViewport?.removeEventListener("resize", reposition);
    window.visualViewport?.removeEventListener("scroll", reposition);
    for (const input of [field, search]) {
      if (input.getAttribute("aria-controls") === grid.id) {
        input.removeAttribute("aria-controls");
        input.removeAttribute("aria-activedescendant");
      }
    }
  }
  function reposition() {
    const rect = field.getBoundingClientRect();
    if (!menu.isConnected || rect.bottom < 0 || rect.top > innerHeight) return close();
    place(menu, field);
  }
  function scroll(e: Event) {
    if (!menu.contains(e.target as Node)) reposition();
  }
  function choose(name: string) {
    close();
    rememberIcon(name);
    field.focus({ preventScroll: true });
    field.setRangeText(":" + name + ":", range.start, range.end, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function more() {
    const offset = grid.childElementCount;
    for (const name of results.slice(offset, offset + 64)) {
      const index = grid.childElementCount;
      const cell = document.createElement("div");
      cell.id = grid.id + "-" + index;
      cell.setAttribute("role", "option");
      cell.setAttribute("aria-label", name);
      cell.append(lucide(name));
      cell.onmousemove = () => {
        if (active !== index) select(index, false);
      };
      cell.onclick = () => choose(name);
      grid.append(cell);
    }
  }
  grid.onscroll = () => {
    if (grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 60) more();
  };
  function select(index: number, reveal = true) {
    grid.children[active]?.removeAttribute("aria-selected");
    active = index;
    if (index >= grid.childElementCount) more();
    const cell = grid.children[index] as HTMLElement;
    if (!cell) return;
    cell.setAttribute("aria-selected", "true");
    const input = document.activeElement === search ? search : field;
    input.setAttribute("aria-controls", grid.id);
    input.setAttribute("aria-activedescendant", cell.id);
    preview.replaceChildren(lucide(results[index]), ":" + results[index] + ":");
    if (reveal) {
      if (cell.offsetTop < grid.scrollTop) grid.scrollTop = cell.offsetTop;
      else if (cell.offsetTop + cell.offsetHeight > grid.scrollTop + grid.clientHeight)
        grid.scrollTop = cell.offsetTop + cell.offsetHeight - grid.clientHeight;
    }
  }
  function show(group = 0) {
    const term = search.value.trim().replace(/^:|:$/g, "");
    const recent = !term && group === 0 ? recentIcons().filter((name) => names.has(name)) : [];
    const { label, names: items } = groups[group];
    results = term
      ? searchIcons(term)
      : !items
        ? [...names]
        : group
          ? items.split(" ")
          : [...new Set([...recent, ...items.split(" ")])];
    heading.textContent = term
      ? "検索結果　" + results.length + "件"
      : group === 0 && recent.length
        ? "最近使ったアイコン・おすすめ"
        : label;
    Array.from(toolbar.children).forEach((button, i) =>
      button.setAttribute("aria-pressed", String(!term && i === group)),
    );
    grid.replaceChildren();
    grid.scrollTop = 0;
    more();
    if (results.length) select(0);
    else {
      preview.textContent = "一致するアイコンがありません";
      search.removeAttribute("aria-activedescendant");
    }
  }
  function open(start: number, end: number, term: string, focus: boolean) {
    range = { start, end };
    search.value = term;
    if (!menu.isConnected) {
      field.parentElement!.append(menu);
      dispose = render(
        () =>
          groups.map((group, i) => (
            <Action
              label={group.label}
              onClick={() => {
                search.value = "";
                show(i);
              }}
            >
              {lucide(group.icon)}
            </Action>
          )),
        toolbar,
      );
      menu.showPopover();
      window.addEventListener("scroll", scroll, true);
      window.addEventListener("resize", reposition);
      window.visualViewport?.addEventListener("resize", reposition);
      window.visualViewport?.addEventListener("scroll", reposition);
    }
    if (focus) search.focus({ preventScroll: true });
    show();
    if (!focus && !results.length) return close();
    reposition();
  }
  function update() {
    if (document.activeElement !== field || field.selectionStart !== field.selectionEnd)
      return close();
    if (!field.value.includes(":")) return close();
    const query = iconQuery(field.value, field.selectionStart ?? 0);
    if (!query) return close();
    const end = field.value[query.end] === ":" ? query.end + 1 : query.end;
    open(query.start, end, query.term, false);
  }
  toggles.set(field, () => {
    if (menu.isConnected) {
      close();
      field.focus();
      return;
    }
    open(field.selectionStart ?? 0, field.selectionEnd ?? 0, "", true);
  });
  menu.onmousedown = (e) => {
    if (e.target !== search) e.preventDefault();
  };
  search.oninput = (e) => {
    e.stopPropagation();
    show();
  };
  search.onfocus = () => {
    if (results.length) select(active, false);
  };
  function blur(e: FocusEvent) {
    if (!menu.contains(e.relatedTarget as Node | null) && e.relatedTarget !== field) close();
  }
  menu.addEventListener("focusout", blur);
  field.addEventListener("blur", (e) => blur(e as FocusEvent));
  field.addEventListener("click", close);
  field.addEventListener("compositionstart", close);
  field.addEventListener("compositionend", update);
  field.addEventListener("input", (e) => {
    if (!(e as InputEvent).isComposing) update();
  });
  function keydown(e: Event) {
    if (!menu.isConnected || !(e instanceof KeyboardEvent) || e.isComposing || e.keyCode === 229)
      return;
    if (e.key === "Tab" && e.target === field && !e.shiftKey) {
      e.preventDefault();
      search.focus();
      return;
    }
    if (e.target === search && e.key === "Enter") e.preventDefault();
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
      if (e.target === field) close();
      return;
    }
    if (!["Escape", "Enter", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      if (e.target === field && ["Home", "End"].includes(e.key)) close();
      return;
    }
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const moves: Record<string, number> = {
      ArrowDown: columns,
      ArrowUp: -columns,
      ArrowLeft: -1,
      ArrowRight: 1,
    };

    if (e.target !== field && e.target !== search && e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === "Escape") {
      close();
      field.focus({ preventScroll: true });
    } else if (e.key === "Enter") {
      if (results[active]) choose(results[active]);
    } else if (results.length)
      select(Math.max(0, Math.min(results.length - 1, active + moves[e.key])));
  }
  field.addEventListener("keydown", keydown, true);
  menu.addEventListener("keydown", keydown, true);
}
