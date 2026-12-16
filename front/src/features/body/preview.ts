import { linkIssues } from "../issues/IssueText";
import DOMPurify from "dompurify";
import { Marked } from "marked";
import mermaid from "mermaid/dist/mermaid.min.js?url";
import draw from "./diagram.js?url&no-inline";
import type { Attachments } from "./attachments";

function escapeHTML(value: string) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

function diagram(source: string) {
  const frame = document.createElement("iframe");
  frame.title = "Mermaid";
  frame.sandbox.add("allow-scripts");
  frame.srcdoc = `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <style>body{margin:0;font:14px sans-serif}main{text-align:center}svg{max-height:96vh}</style>
    <main>描画中…</main><pre hidden>${escapeHTML(source)}</pre>
    <script src="${mermaid}"></script><script src="${draw}"></script>`;
  return frame;
}

export function renderPreview(
  root: HTMLElement,
  body: string,
  attachments: Attachments,
  titles: ReadonlyMap<number, string>,
) {
  const images: string[] = [];
  const parser = new Marked({
    breaks: true,
    renderer: {
      html: ({ text }) => escapeHTML(text),
      image({ href, text }) {
        const url =
          attachments.preview(href) ??
          (/^\/api\/images\/issues\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/.test(href) ? href : null);
        if (!url) return escapeHTML(text || "外部画像");
        return `<span data-image="${images.push(url) - 1}">${escapeHTML(text)}</span>`;
      },
    },
  });
  const html = parser.parse(body, { async: false });
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true },
  });
  if (!fragment) {
    root.textContent = body;
    return;
  }
  for (const node of fragment.querySelectorAll("span[data-image]")) {
    const img = new Image();
    img.alt = node.textContent || "画像";
    img.src = images[Number(node.getAttribute("data-image"))];
    node.replaceWith(img);
  }
  for (const link of fragment.querySelectorAll("a")) {
    if (!/^https?:\/\//i.test(link.getAttribute("href") || "")) link.removeAttribute("href");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  for (const code of fragment.querySelectorAll("pre > code.language-mermaid")) {
    code.parentElement!.replaceWith(diagram(code.textContent || ""));
  }
  linkIssues(fragment, titles);
  root.replaceChildren(fragment);
}
