import { onCleanup } from "solid-js";
import ui from "../design/components.module.css";
import styles from "./App.module.css";

export function confirmLeave(
  action = "移動する",
  description = "このまま続けると、変更は保存されず、未投稿のコメントも失われます。",
) {
  const dialog = document.createElement("dialog");
  dialog.className = styles.confirmLeave;
  dialog.setAttribute("aria-label", "未保存の変更があります");
  const heading = document.createElement("h2");
  heading.textContent = "未保存の変更があります";
  const text = document.createElement("p");
  text.textContent = description;
  const buttons = document.createElement("div");
  buttons.className = ui.bar;
  for (const label of ["編集を続ける", action]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    if (label === action) button.className = ui.primary;
    button.onclick = () => dialog.close(label);
    buttons.append(button);
  }
  dialog.append(heading, text, buttons);
  document.querySelector("." + styles.app)!.append(dialog);
  return new Promise<boolean>((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === action);
    };
    dialog.showModal();
  });
}

let intercept: ((go: () => void) => void) | undefined;
let lastHomeRequest = -Infinity;
export function goHome(e: MouseEvent) {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
  e.preventDefault();
  // Both unfiltered entry points already render the home list.
  if (!location.search && (location.pathname === "/" || location.pathname === "/issues")) {
    if (location.pathname !== "/" || location.hash) {
      history.replaceState(history.state, "", "/");
      document.title = "棋譜";
    }
    return;
  }
  const go = () => {
    const now = performance.now();
    if (now - lastHomeRequest < 1000) return;
    lastHomeRequest = now;
    location.assign("/");
  };
  if (intercept) intercept(go);
  else go();
}

export function navigate(url: string | URL, replace = false) {
  const go = () => (replace ? location.replace(url) : location.assign(url));
  if (intercept) intercept(go);
  else go();
}

export function guardChanges(changed: () => boolean) {
  let leaving = false;
  let asking = false;
  const dirty = () => !leaving && changed();
  intercept = async (go) => {
    if (!dirty()) return go();
    if (asking) return;
    asking = true;
    const accepted = await confirmLeave();
    asking = false;
    if (!accepted) return;
    leaving = true;
    go();
  };
  function link(e: MouseEvent) {
    if (
      e.defaultPrevented ||
      e.button ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      !dirty()
    )
      return;
    const a = e.target instanceof Element && e.target.closest<HTMLAnchorElement>("a[href]");
    if (
      !a ||
      a.target ||
      a.hasAttribute("download") ||
      a.origin !== location.origin ||
      a.getAttribute("href")?.startsWith("#")
    )
      return;
    e.preventDefault();
    navigate(a.href);
  }
  function unload(e: BeforeUnloadEvent) {
    if (dirty()) {
      e.preventDefault();
      e.returnValue = true;
    }
  }
  window.addEventListener("click", link);
  window.addEventListener("beforeunload", unload);
  onCleanup(() => {
    intercept = undefined;
    window.removeEventListener("click", link);
    window.removeEventListener("beforeunload", unload);
  });
}
