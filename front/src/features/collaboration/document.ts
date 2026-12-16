import * as Y from "yjs";

// Each participant starts at the same persisted revision. Only the seed uses
// a fixed client ID. Subsequent edits use the browser's random Yjs client ID.
export function sharedBody(initial: string) {
  const doc = new Y.Doc({ gc: false });
  const text = doc.getText("body");
  const client = doc.clientID;
  doc.clientID = 0;
  text.insert(0, initial);
  doc.clientID = client || 1;
  const base = Y.encodeStateVector(doc);

  function edit(next: string) {
    const previous = text.toString();
    if (previous === next) return;
    let start = 0,
      end = 0;
    const limit = Math.min(previous.length, next.length);
    while (start < limit && previous[start] === next[start]) start++;
    if (start && /[\uD800-\uDBFF]/.test(previous[start - 1])) start--;
    while (start + end < limit && previous.at(-1 - end) === next.at(-1 - end)) end++;
    if (end && /[\uDC00-\uDFFF]/.test(previous.at(-end)!)) end--;
    doc.transact(() => {
      if (previous.length > start + end) text.delete(start, previous.length - start - end);
      if (next.length > start + end) text.insert(start, next.slice(start, next.length - end));
    }, "local");
  }
  function receive(data: Uint8Array) {
    validateUpdate(data);
    Y.applyUpdate(doc, data, "peer");
    if (doc.share.size !== 1 || text.length > 100000 || doc.store.clients.size > 128)
      throw Error("size");
  }
  return { doc, text, edit, receive, changes: () => Y.encodeStateAsUpdate(doc, base) };
}

export function validateUpdate(data: Uint8Array) {
  if (!data.length || data.length > 49152) throw Error("size");
  const { structs, ds } = Y.decodeUpdate(data);
  if (structs.length > 4096 || ds.clients.size > 128) throw Error("size");
  for (const item of structs) {
    if (
      !(item instanceof Y.Item) ||
      !(item.content instanceof Y.ContentString) ||
      item.parentSub !== null ||
      (item.parent !== null && (item.parent as unknown) !== "body") ||
      item.id.client === 0
    )
      throw Error("invalid body update");
  }

  for (const ranges of ds.clients.values()) {
    for (const { clock, len } of ranges)
      if (!Number.isSafeInteger(clock + len) || len <= 0 || clock + len > 8000000)
        throw Error("range");
  }
}
