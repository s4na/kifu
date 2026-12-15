// Parse in an inert template. Keep layout and typography only, then render in
// an opaque, scriptless frame. The answer form always lives outside this frame.
const tags = new Set(
  "style main header footer section article a div h1 h2 h3 h4 h5 h6 p br hr span strong em b i small s u mark pre code blockquote ul ol li dl dt dd table thead tbody tfoot tr th td caption figure figcaption sup sub details summary".split(
    " ",
  ),
);
export function staticHTML(body: string) {
  const template = document.createElement("template");
  template.innerHTML = body;
  for (const el of template.content.querySelectorAll("*")) {
    if (!(el instanceof HTMLElement) || !tags.has(el.localName)) {
      el.remove();
      continue;
    }
    for (const { name } of Array.from(el.attributes)) {
      if (!["class", "style", "colspan", "rowspan"].includes(name)) el.removeAttribute(name);
    }
  }
  return `<!doctype html><html lang="ja"><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>*{box-sizing:border-box}body{font:14px/1.55 system-ui,sans-serif;color:#191918;margin:16px;overflow-wrap:anywhere}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:5px}pre{white-space:pre-wrap}</style>
</head><body>${template.innerHTML}</body></html>`;
}
