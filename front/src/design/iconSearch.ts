import catalog from "../../../backend/internal/icons/catalog.json" with { type: "json" };

const names = new Set(catalog.map(([name]) => name));

export function searchIcons(term: string) {
  const q = term.toLowerCase();
  const groups: string[][] = [[], [], [], []];
  for (const [name, tags] of catalog) {
    if (name === q) groups[0].push(name);
    else if (name.startsWith(q)) groups[1].push(name);
    else if (name.includes(q)) groups[2].push(name);
    else if (tags.includes(q)) groups[3].push(name);
  }
  return groups.flat().slice(0, 24);
}

// A closing colon, a URL, a mention or a time should not take over the Enter key.
export function iconQuery(text: string, end: number) {
  const prefix = text.slice(0, end);
  const match = /:([\p{L}\p{N}-]*)$/u.exec(prefix);
  if (!match || /(?:https?:\/\/|(?:^|\s)@)\S*$/i.test(prefix)) return null;
  const start = end - match[0].length;
  const before = prefix.slice(0, start);
  if (/:([a-z0-9-]+)$/i.test(before) || /https?$/i.test(before)) return null;
  if (/\d$/.test(before) && /^\d*$/.test(match[1])) return null;
  if (/\x60[^\x60\n]*$/.test(before) && before.split("\x60").length % 2 === 0) return null;
  return { start, end, term: match[1] };
}

export function iconParts<T>(text: string, draw: (name: string) => T): (string | T)[] {
  const parts: (string | T)[] = [];
  const tokens = /```[\s\S]*?(?:```|$)|`[^`\n]*`|https?:\/\/[^\s]+|:([a-z0-9-]+):/g;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    if (!names.has(match[1])) continue;
    if (match.index > offset) parts.push(text.slice(offset, match.index));
    parts.push(draw(match[1]));
    offset = match.index + match[0].length;
  }
  if (offset < text.length) parts.push(text.slice(offset));
  return parts;
}
