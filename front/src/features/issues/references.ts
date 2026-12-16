type Part = string | { id: number; title: string };
export function references(
  text: string,
  titles: ReadonlyMap<number, string>,
  includeUnknown = false,
): Part[] {
  // Plain text can contain code and URL fragments. Markdown code and links
  // are also excluded by the preview's DOM walker.
  const tokens =
    /```[\s\S]*?(?:```|$)|`[^`\n]*`|https?:\/\/[^\s]+|(?<![\w#\\/])#([1-9][0-9]{0,15})(?!\w)/gi;
  const parts: Part[] = [];
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    if (!match[1]) continue;
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id)) continue;
    const title = titles.get(id) ?? "";
    if (!title && !includeUnknown) continue;
    if (match.index > offset) parts.push(text.slice(offset, match.index));
    parts.push({ id, title });
    offset = match.index + match[0].length;
  }
  if (offset < text.length) parts.push(text.slice(offset));
  return parts;
}
