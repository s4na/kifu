import { parse, type Block, type Field } from "./blocks.ts";

export type Values = ReadonlyMap<string, string>;
export type SurfaceModel = ReturnType<typeof createSurface>;

const maxBytes = 64 * 1024;

function freeze(block: Block) {
  if ("when" in block && block.when) Object.freeze(block.when);
  if (block.type === "choice") Object.freeze(block.options);
  if (block.type === "table") {
    block.rows.forEach((row) => Object.freeze(row));
    Object.freeze(block.rows);
  }
  return Object.freeze(block);
}

// A stream owns its definition. User edits live separately and never enter serialize().
export function createSurface(source?: string | readonly Block[]) {
  let fields = new Map<string, Field>();
  const values = new Map<string, string>();
  const listeners = new Set<() => void>();
  const encoder = new TextEncoder();
  let blocks: readonly Block[] = Object.freeze([]);
  let pending = "";
  let closed = false;
  let bytes = 0;
  let serializedBytes = 0;

  function notify() {
    for (const listener of listeners) listener();
  }
  function append(chunk: string, done: boolean) {
    if (closed) throw new Error("画面の読み込みは終了しています。");
    // Any invalid chunk ends the stream. Never publish part of a rejected batch.
    closed = true;
    if (typeof chunk !== "string") throw new TypeError("文字列を指定してください。");
    // An astral character split across two JS strings takes four UTF-8 bytes,
    // not two separately encoded replacement characters.
    if (/[\ud800-\udbff]$/.test(pending) && /^[\udc00-\udfff]/.test(chunk)) bytes -= 2;
    bytes += chunk.length > maxBytes ? chunk.length : encoder.encode(chunk).length;
    if (bytes > maxBytes) throw new Error("画面のデータが大きすぎます。");
    if (!done && !chunk.includes("\n")) {
      pending += chunk;
      closed = false;
      return;
    }
    const lines = (pending + chunk).split("\n");
    pending = done ? "" : lines.pop()!;
    const added: Block[] = [];
    const staged = new Map(fields);
    for (const line of lines) {
      if (!line.trim()) continue;
      const count = blocks.length + added.length + 1;
      if (count > 64) throw new Error("画面の部品が64件を超えています。");
      let block: Block;
      try {
        block = freeze(parse(line, staged));
      } catch {
        throw new Error(`画面の${count}件目の部品を読み取れませんでした。`);
      }
      // JSON.stringify can expand numbers such as 1e6. Every definition must be reloadable.
      serializedBytes += encoder.encode(JSON.stringify(block)).length + (count > 1 ? 1 : 0);
      if (serializedBytes > maxBytes) throw new Error("画面のデータが大きすぎます。");
      if ("id" in block) staged.set(block.id, block);
      added.push(block);
    }
    if (done && !blocks.length && !added.length) throw new Error("表示する部品がありません。");
    closed = done;
    if (!added.length) return;
    fields = staged;
    for (const block of added) {
      if ("id" in block) {
        values.set(block.id, block.type === "slider" ? String(block.value) : "");
      }
    }
    blocks = Object.freeze([...blocks, ...added]);
    notify();
  }

  function setValue(id: string, value: string | number) {
    const field = fields.get(id);
    if (!field) throw new RangeError("指定された入力欄がありません。");
    if (typeof value !== "string" && typeof value !== "number")
      throw new TypeError("文字列か数値を指定してください。");
    const text = String(value);
    if (field.type === "slider") {
      const n = Number(value);
      if (!Number.isSafeInteger(n) || String(n) !== text || n < field.min || n > field.max)
        throw new RangeError("スライダーの範囲内の整数を指定してください。");
    } else if (
      typeof value !== "string" ||
      (field.type === "choice"
        ? value !== "" && !field.options.includes(value)
        : value.length > 2000 || /[\r\n]/.test(value))
    ) {
      throw new RangeError("入力欄に使えない値です。");
    }
    if (values.get(id) === text) return false;
    values.set(id, text);
    notify();
    return true;
  }

  if (source !== undefined) {
    append(
      typeof source === "string" ? source : source.map((b) => JSON.stringify(b)).join("\n"),
      true,
    );
  }
  return {
    get blocks() {
      return blocks;
    },
    get values(): Values {
      return new Map(values);
    },
    setValue,
    write: (chunk: string) => append(chunk, false),
    finish: (tail = "") => append(tail, true),
    serialize: () => blocks.map((b) => JSON.stringify(b)).join("\n"),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
