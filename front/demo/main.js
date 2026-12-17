import "../src/design/tokens.css";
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
  if (url.pathname === "/api/reload") return new Response(null, { status: 204 });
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

async function mount() {
  const url = currentURL();
  const response = await request({ method: "GET", path: url.pathname + url.search, body: "" });
  if (response.redirect) return location.replace(browserURL(response.redirect));
  if (response.status !== 200) throw new Error(response.body);
  const page = new DOMParser().parseFromString(response.body, "text/html").getElementById("page");
  document.getElementById("page").textContent = page.textContent;
  document.title = JSON.parse(page.textContent).title + " · 棋譜 デモ";
  document.getElementById("app").removeAttribute("role");
  window.addEventListener("kifu-reset", async () => {
    if (!confirm("このブラウザのデモの変更と下書きを消して、初期状態に戻しますか？")) return;
    try {
      await request({ reset: true });
      location.replace(location.pathname);
    } catch (error) {
      alert(String(error));
    }
  });
  await import("../src/app/App.tsx");
}
mount().catch((error) => {
  const root = document.getElementById("app");
  root.textContent = "デモを開けませんでした。" + String(error);
  const link = document.createElement("a");
  link.href = location.pathname;
  link.textContent = "トップに戻る";
  root.append(link);
});
