// Report the rendered result without granting the sandbox access to the parent DOM.
const target = document.querySelector("main");
function report() {
  const svg = target.querySelector("svg");
  if (!svg && target.textContent === "描画中…") return;
  observer.disconnect();
  window.top.postMessage({ svg: !!svg, text: target.textContent }, "*");
}
const observer = new MutationObserver(report);
observer.observe(target, { childList: true, subtree: true });
report();
