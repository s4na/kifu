import { iconQuery, searchIcons } from "./iconSearch";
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
  menu.style.removeProperty("max-height");
  const above = space < Math.min(300, menu.scrollHeight) && y - top > space;
  menu.style.maxHeight = "min(300px," + Math.max(0, above ? y - top - 14 : space) + "px)";
  menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + "px";
  menu.style.top = (above ? y - menu.offsetHeight - 6 : bottom) + "px";
}

let paletteId = 0;
export function iconPalette(field: Field) {
  const menu = document.createElement("div");
  menu.className = styles.palette;
  menu.popover = "manual";
  menu.id = "icons-" + ++paletteId;
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-label", "アイコン候補");
  let active = 0;
  function close() {
    window.removeEventListener("scroll", scroll, true);
    window.removeEventListener("resize", reposition);
    window.visualViewport?.removeEventListener("resize", reposition);
    window.visualViewport?.removeEventListener("scroll", reposition);
    if (!menu.isConnected) return;
    menu.remove();
    if (field.getAttribute("aria-controls") === menu.id) {
      field.removeAttribute("aria-controls");
      field.removeAttribute("aria-activedescendant");
    }
  }
  function reposition() {
    const rect = field.getBoundingClientRect();
    if (!menu.isConnected || rect.bottom < 0 || rect.top > innerHeight) return close();
    place(menu, field);
  }
  function scroll(event: Event) {
    if (event.target !== menu) reposition();
  }
  function select(index: number) {
    const options = menu.querySelectorAll<HTMLElement>('[role="option"]');
    options[active]?.setAttribute("aria-selected", "false");
    active = (index + options.length) % options.length;
    const row = options[active];
    row.setAttribute("aria-selected", "true");
    field.setAttribute("aria-activedescendant", row.id);
    if (row.offsetTop < menu.scrollTop) menu.scrollTop = index === 0 ? 0 : row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = row.offsetTop + row.offsetHeight - menu.clientHeight;
  }
  function update() {
    close();
    if (document.activeElement !== field || field.selectionStart !== field.selectionEnd) return;
    if (!field.value.includes(":")) return;
    const query = iconQuery(field.value, field.selectionStart ?? 0);
    if (!query) return;
    const names = searchIcons(query.term);
    if (!names.length) return;
    menu.replaceChildren();
    const hint = document.createElement("small");
    hint.textContent = matchMedia("(pointer: coarse)").matches
      ? "アイコンを選択"
      : "アイコン　↑↓ 選択　Enter 決定　Esc 閉じる";
    menu.append(hint);
    names.forEach((name, index) => {
      const row = document.createElement("div");
      row.id = menu.id + "-" + index;
      row.setAttribute("role", "option");
      row.setAttribute("aria-label", name);
      row.append(lucide(name), name);
      row.onmousemove = () => {
        if (index !== active) select(index);
      };
      row.onclick = () => {
        close();
        const end = field.value[query.end] === ":" ? query.end + 1 : query.end;
        field.setRangeText(":" + name + ":", query.start, end, "end");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      };
      menu.append(row);
    });
    field.parentElement!.append(menu);
    menu.showPopover();
    menu.scrollTop = 0;
    place(menu, field);
    field.setAttribute("aria-controls", menu.id);
    select(0);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("scroll", reposition);
  }
  menu.onmousedown = (e) => e.preventDefault();
  field.addEventListener("blur", close);
  field.addEventListener("click", close);
  field.addEventListener("compositionstart", close);
  field.addEventListener("compositionend", update);
  field.addEventListener("input", (e) => {
    if (!(e as InputEvent).isComposing) update();
  });
  field.addEventListener(
    "keydown",
    (e) => {
      if (!menu.isConnected || !(e instanceof KeyboardEvent) || e.isComposing || e.keyCode === 229)
        return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return close();
      if (["ArrowLeft", "ArrowRight", "Home", "End", "Tab"].includes(e.key)) return close();
      if (!["ArrowDown", "ArrowUp", "Escape", "Enter"].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") close();
      else if (e.key === "Enter")
        menu.querySelector<HTMLElement>('[aria-selected="true"]')?.click();
      else select(active + (e.key === "ArrowDown" ? 1 : -1));
    },
    true,
  );
}
