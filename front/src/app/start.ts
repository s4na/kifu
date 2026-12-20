import "../design/tokens.css";
import "../design/base.css";
import { styleActions } from "../design/action";
import { watchReload } from "../api/reload";
import type { Page } from "./pages";

const preview = document.querySelector<HTMLElement>("[data-preview]")!;
const page: Page = JSON.parse(document.getElementById("page")!.textContent!);
styleActions(preview);
const events = new AbortController();
let stopWatching: (() => void) | undefined;
let loading = false;
let intent: string | undefined;

async function start(action?: string) {
  intent ??= action;
  if (loading) return;
  loading = true;
  preview.setAttribute("aria-busy", "true");
  try {
    const app = await import("./App");
    app.mount(page, intent);
    events.abort();
    stopWatching?.();
  } catch {
    intent = undefined;
    loading = false;
    if (!preview.isConnected) document.getElementById("app")!.replaceChildren(preview);
    preview.removeAttribute("aria-busy");
    preview.querySelector<HTMLElement>('[role="alert"]')!.hidden = false;
  }
}

function browse() {
  const { signal } = events;
  preview.addEventListener(
    "click",
    (event) => {
      if (event.button) return;
      const target =
        event.target instanceof Element && event.target.closest<HTMLElement>("[data-start]");
      if (!target) return;
      if (
        target instanceof HTMLAnchorElement &&
        (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      )
        return;
      event.preventDefault();
      void start(target.dataset.start);
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        void start("search");
      }
    },
    { signal },
  );
  window.addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted) location.reload();
    },
    { signal },
  );
  stopWatching = watchReload((version) => {
    if (version !== page.dataVersion) void start();
  });
}

if (
  page.pending &&
  location.hash !== "#workspace" &&
  (page.screen === "dashboard" ||
    (page.screen === "list" &&
      page.current.mode === "list" &&
      page.current.query !== "archived:true" &&
      !page.current.initiativeId))
) {
  browse();
  if (page.screen === "dashboard") {
    void import("./agenda")
      .then(({ agenda }) => {
        if (preview.isConnected) agenda(page, preview, events.signal, () => void start());
      })
      .catch(() => void start());
  }
} else {
  void start();
}
