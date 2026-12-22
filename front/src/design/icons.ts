import raw from "lucide-static/icon-nodes.json?raw";
import { iconParts } from "./iconSearch";
import styles from "./icons.module.css";

type Nodes = Record<string, [string, Record<string, string>][]>;
let nodes: Nodes | undefined;

export function lucide(name: string) {
  nodes ??= JSON.parse(raw) as Nodes;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", ":" + name + ":");
  svg.classList.add(styles.icon);
  for (const [tag, attributes] of nodes[name]) {
    const shape = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    svg.append(shape);
  }
  return svg;
}
export function iconText(text: string) {
  return text.includes(":") ? iconParts(text, lucide) : [text];
}
