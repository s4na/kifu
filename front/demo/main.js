import "../src/design/tokens.css";
import { setPageVisitor, hasChanges, confirmLeave } from "../src/app/navigation";
import { currentURL, browserURL } from "../src/app/route";

const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
function request(data) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    function fail() {
      port1.close();
      reject(new Error("デモを読み込めませんでした。再読み込みしてください。"));
    }
    worker.addEventListener("error", fail, { once: true });
    port1.onmessage = ({ data }) => {
      worker.removeEventListener("error", fail);
      port1.close();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.postMessage(data, [port2]);
  });
}

const network = window.fetch;
window.fetch = async (input, options) => {
  const req = new Request(input, options);
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return network(req);
  if (url.pathname === "/api/voice/status")
    return Response.json({ unsupported: true, error: "公開デモでは音声入力を利用できません。" });
  if (url.pathname === "/api/images/issues")
    return new Response("公開デモでは画像を添付できません。", { status: 400 });
  const body = await req.text();
  req.signal.throwIfAborted();
  const response = await request({ method: req.method, path: url.pathname + url.search, body });
  req.signal.throwIfAborted();
  return new Response(response.body, {
    status: response.status,
    headers: { "Content-Type": "application/json" },
  });
};

async function loadPage(href) {
  const url = currentURL(href);
  const response = await request({ method: "GET", path: url.pathname + url.search, body: "" });
  if (response.redirect) return { redirect: browserURL(response.redirect) };
  if (response.status !== 200) throw new Error(response.body);
  const page = new DOMParser().parseFromString(response.body, "text/html").getElementById("page");
  return { text: page.textContent, page: JSON.parse(page.textContent) };
}

function setPage({ text, page }) {
  document.getElementById("page").textContent = text;
  document.title = page.title + " · 棋譜 デモ";
}

async function mount() {
  const [initial, app] = await Promise.all([loadPage(location.href), import("../src/app/App.tsx")]);
  if (initial.redirect) return location.replace(initial.redirect);
  setPage(initial);
  document.getElementById("app").removeAttribute("role");
  let dispose = await app.mount();
  let renderedIndex = history.state?.index ?? 0;
  history.replaceState({ index: renderedIndex }, "");
  history.scrollRestoration = "manual";
  let revision = 0;
  const scroll = new Map();

  // Let Go prepare the next document while the current view stays visible.
  // Commit the URL and replace the Solid root together, before the next paint.
  async function visit(href, replace, traversal = false) {
    const token = ++revision;
    const initialForm = document.querySelector("dialog[open] form");
    try {
      const next = await loadPage(href);
      if (token !== revision) return;
      // The browser moves before popstate. A click can supersede that
      // traversal while the previous page is still on screen.
      const position = history.state.index;
      const form = document.querySelector("dialog[open] form");
      // Keep a newly opened editor. Ask about unsaved edits only after
      // loading, so no editable interval follows the confirmation.
      const cancel = traversal
        ? (hasChanges() || form) && !confirm("保存していない変更を破棄して移動しますか？")
        : (form && form !== initialForm) || (hasChanges() && !(await confirmLeave()));
      if (token !== revision) return;
      if (cancel) {
        if (position !== renderedIndex) history.go(renderedIndex - position);
        return;
      }
      if (next.redirect) return location.replace(next.redirect);
      scroll.set(renderedIndex, window.scrollY);
      if (!traversal) {
        if (replace) history.replaceState({ index: position }, "", href);
        else history.pushState({ index: position + 1 }, "", href);
      }
      renderedIndex = history.state.index;
      const top = document.querySelector("aside")?.scrollTop ?? 0;
      dispose();
      setPage(next);
      dispose = app.renderPage(next.page);
      const sidebar = document.querySelector("aside");
      if (sidebar) sidebar.scrollTop = top;
      window.scrollTo(0, traversal ? (scroll.get(renderedIndex) ?? 0) : 0);
    } catch {
      if (token !== revision) return;
      if (traversal || location.href === href) location.reload();
      else if (replace) location.replace(href);
      else location.assign(href);
    }
  }
  setPageVisitor(visit);
  window.addEventListener("popstate", (event) => {
    ++revision;
    const target = event.state?.index;
    if (target === undefined) return location.reload();
    if (target === renderedIndex) return;
    void visit(location.href, false, true);
  });
  window.addEventListener("kifu-reset", async () => {
    if (!confirm("このブラウザのデモの変更と下書きを消して、初期状態に戻しますか？")) return;
    try {
      await request({ reset: true });
      location.replace(location.pathname);
    } catch (error) {
      alert(String(error));
    }
  });
}
mount().catch((error) => {
  const root = document.getElementById("app");
  root.textContent = "デモを開けませんでした。" + String(error);
  const link = document.createElement("a");
  link.href = location.pathname;
  link.textContent = "トップに戻る";
  root.append(link);
});
