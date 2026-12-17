import { render } from "@solidjs/web";
import { Action, Dialog } from "../design/ui";
import { browserURL } from "./route";
import { onCleanup } from "solid-js";
import ui from "../design/components.module.css";
import styles from "./App.module.css";

export function confirmLeave(
  action = "移動する",
  description = "このまま続けると、変更は保存されず、未投稿のコメントも失われます。",
) {
  const host = document.createElement("div");
  document.querySelector("." + styles.app)!.append(host);
  return new Promise<boolean>((resolve) => {
    let dialog!: HTMLDialogElement;
    const dispose = render(
      () => (
        <Dialog
          bind={(el) => {
            dialog = el;
          }}
          class={styles.confirmLeave}
          aria-label="未保存の変更があります"
          onClose={() => {
            const accepted = dialog.returnValue === action;
            dispose();
            host.remove();
            resolve(accepted);
          }}
        >
          <h2>未保存の変更があります</h2>
          <p>{description}</p>
          <div class={ui.bar}>
            <Action onClick={() => dialog.close()}>編集を続ける</Action>
            <Action variant="primary" onClick={() => dialog.close(action)}>
              {action}
            </Action>
          </div>
        </Dialog>
      ),
      host,
    );
    dialog.showModal();
  });
}

let intercept: ((go: () => void) => void) | undefined;
let visit: ((href: string, replace: boolean) => void) | undefined;
export function setPageVisitor(visitor: NonNullable<typeof visit>) {
  visit = visitor;
}
let dirtyPage: (() => boolean) | undefined;
export const hasChanges = () => dirtyPage?.() ?? false;

let pendingURL = "";
let requestedAt = -Infinity;

export function navigate(url: string | URL, replace = false) {
  const href = new URL(browserURL(url), location.href).href;
  if (href === location.href) return;
  // Pages checks for edits after its asynchronous load, just before rendering.
  if (visit) return visit(href, replace);
  const go = () => {
    const now = performance.now();
    if (href === pendingURL && now - requestedAt < 1000) return;
    pendingURL = href;
    requestedAt = now;
    if (replace) location.replace(href);
    else location.assign(href);
  };
  if (intercept) intercept(go);
  else go();
}

// Run after component handlers so links that open overlays keep their own behavior.
export function handlePageLinks(closeMenu: () => void) {
  function link(e: MouseEvent) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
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
    if (a.href === location.href) {
      closeMenu();
      return;
    }
    navigate(a.href);
  }
  window.addEventListener("click", link);
  onCleanup(() => window.removeEventListener("click", link));
}

export function guardChanges(changed: () => boolean) {
  let leaving = false;
  let asking = false;
  const dirty = () => !leaving && changed();
  dirtyPage = dirty;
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
  function unload(e: BeforeUnloadEvent) {
    if (dirty()) {
      e.preventDefault();
      e.returnValue = true;
    }
  }
  window.addEventListener("beforeunload", unload);
  onCleanup(() => {
    intercept = undefined;
    dirtyPage = undefined;
    window.removeEventListener("beforeunload", unload);
  });
}
