import { references } from "./references";
import styles from "./IssueText.module.css";

type Titles = ReadonlyMap<number, string>;

function linkedText(text: string, titles: Titles) {
  return references(text, titles).map((part) => {
    if (typeof part === "string") return part;
    const link = document.createElement("a");
    link.href = "/issues/" + part.id;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = "イシュー " + part.id + " を新しいタブで開く";
    link.className = styles.reference;
    link.textContent = part.title;
    return link;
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
      node.data.includes("#") &&
      !node.parentElement?.closest("a,code,pre")
    )
      nodes.push(node);
  }
  for (const node of nodes) node.replaceWith(...linkedText(node.data, titles));
}
