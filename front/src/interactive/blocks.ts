export type Choice = { type: "choice"; id: string; label: string; options: string[] };
type Slider = {
  type: "slider";
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
};
type Field = Choice | Slider | { type: "input"; id: string; label: string };
type Conditional = { when?: [string, string] };
export type Block =
  | Field
  | { type: "heading"; text: string }
  | (Conditional &
      (
        | { type: "text"; text: string }
        | { type: "table"; rows: string[][] }
        | { type: "metric"; label: string; source: string; factor: number; unit: string }
      ));

const validText = (value: unknown): value is string =>
  typeof value === "string" && !!value.trim() && value.length <= 4096;

// Blocks can refer only to earlier fields. No source strings, dynamic attributes or callbacks.
function parse(line: string, fields: Map<string, Field>): Block {
  const b = JSON.parse(line);
  const keys = (...allowed: string[]) =>
    Object.keys(b).every((key) => key === "type" || allowed.includes(key));
  if (b?.when !== undefined) {
    if (!Array.isArray(b.when) || b.when.length !== 2) throw new Error();
    const ref = fields.get(b.when[0]);
    if (ref?.type !== "choice" || !ref.options.includes(b.when[1])) throw new Error();
  }
  switch (b?.type) {
    case "heading":
    case "text":
      if ((b.type === "heading" ? keys("text") : keys("text", "when")) && validText(b.text))
        return b;
      break;
    case "table":
      if (
        keys("rows", "when") &&
        Array.isArray(b.rows) &&
        b.rows.length >= 2 &&
        b.rows.length <= 30 &&
        b.rows.every(
          (row: unknown) =>
            Array.isArray(row) &&
            row.length > 0 &&
            row.length <= 8 &&
            row.length === b.rows[0].length &&
            row.every((cell) => typeof cell === "string"),
        )
      )
        return b;
      break;
    case "metric":
      if (
        keys("label", "source", "factor", "unit", "when") &&
        validText(b.label) &&
        fields.get(b.source)?.type === "slider" &&
        Number.isFinite(b.factor) &&
        typeof b.unit === "string" &&
        b.unit.length <= 32 &&
        Number.isFinite(b.factor * Number.MAX_SAFE_INTEGER)
      )
        return b;
      break;
    case "input":
    case "slider":
    case "choice": {
      if (
        !validText(b.id) ||
        !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(b.id) ||
        fields.has(b.id) ||
        !validText(b.label)
      )
        break;
      if (b.type === "input" && !keys("id", "label")) break;
      if (
        b.type === "slider" &&
        !(
          keys("id", "label", "min", "max", "value") &&
          [b.min, b.max, b.value].every(Number.isSafeInteger) &&
          b.min < b.max &&
          b.min <= b.value &&
          b.value <= b.max
        )
      )
        break;
      if (
        b.type === "choice" &&
        !(
          keys("id", "label", "options") &&
          Array.isArray(b.options) &&
          b.options.length >= 2 &&
          b.options.length <= 12 &&
          b.options.every((s: unknown) => validText(s) && s === s.trim() && !/[\r\n]/.test(s)) &&
          new Set(b.options).size === b.options.length
        )
      )
        break;
      fields.set(b.id, b);
      return b;
    }
  }
  throw new Error();
}

export function blockStream() {
  const fields = new Map<string, Field>();
  let pending = "";
  let count = 0;
  let bytes = 0;
  return (delta: string, done = false) => {
    bytes += new TextEncoder().encode(delta).length;
    if (bytes > 65536) throw new Error("画面のデータが大きすぎます。");
    const lines = (pending + delta).split("\n");
    pending = done ? "" : lines.pop()!;
    const blocks: Block[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      if (++count > 64) throw new Error("画面の部品が64件を超えています。");
      try {
        blocks.push(parse(line, fields));
      } catch {
        throw new Error(`画面の${count}件目の部品を読み取れませんでした。`);
      }
    }
    if (done && !count) throw new Error("表示する部品がありません。");
    return blocks;
  };
}

export function readBlocks(body: string) {
  return blockStream()(body, true);
}
