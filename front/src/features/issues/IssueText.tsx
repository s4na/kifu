import { iconText } from "../../design/icons";
import { browserURL } from "../../app/route";
import { lookup } from "../../api/client";
import { references } from "./references";
import styles from "./IssueText.module.css";

type Titles = ReadonlyMap<number, string>;

// Collect off-page references from the same render into a single lookup.
const missing = new Map<number, HTMLSpanElement[]>();
async function resolveReferences() {
  const batch = new Map(missing);
  missing.clear();
  try {
    const items = await lookup([...batch.keys()]);
    for (const item of items) {
      if (item.kind === "issue")
        for (const span of batch.get(item.id) ?? [])
          span.replaceChildren(issueLink(item.id, item.title));
    }
  } catch {
    /* Keep the original #id if the lookup is unavailable. */
  }
}
export function issueLink(id: number, title: string) {
  const link = document.createElement("a");
  link.href = browserURL("/issues/" + id);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.title = "イシュー " + id + " を新しいタブで開く";
  link.className = styles.reference;
  link.append(...iconText(title));
  return link;
}
function linkedText(text: string, titles: Titles) {
  return references(text, titles, true).flatMap((part): (string | Node)[] => {
    if (typeof part === "string") return iconText(part);
    if (part.title) return [issueLink(part.id, part.title)];
    const span = document.createElement("span");
    span.textContent = "#" + part.id;
    if (!missing.size) queueMicrotask(resolveReferences);
    if (!missing.has(part.id)) missing.set(part.id, []);
    missing.get(part.id)!.push(span);
    return [span];
  });
}

export function IssueText(props: { text: string; titles: Titles }) {
  return <span>{linkedText(props.text, props.titles)}</span>;
}

// Replace text nodes only after sanitization. Never interpret issue titles as HTML.
export function linkIssues(fragment: DocumentFragment, titles: Titles) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (
      node instanceof Text &&
      /[#:]/.test(node.data) &&
      !node.parentElement?.closest("a,code,pre")
    )
      nodes.push(node);
  }
  for (const node of nodes) node.replaceWith(...linkedText(node.data, titles));
}
