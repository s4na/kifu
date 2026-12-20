export type Choice = { type: "choice"; id: string; label: string; options: readonly string[] };
type Slider = {
  type: "slider";
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
};
export type Field = Choice | Slider | { type: "input"; id: string; label: string };
export type Matrix = {
  type: "matrix";
  source: string;
  rows: readonly {
    id: string;
    label: string;
    weight: number;
    cells: readonly { score: number | null; reason: string }[];
  }[];
};
type Checklist = {
  type: "checklist";
  label: string;
  items: readonly { id: string; label: string }[];
};
export type Control =
  | Field
  | { type: "select"; id: string; value: string; options: readonly string[] };
type Conditional = { when?: readonly [string, string] };
export type Block = Readonly<
  | Field
  | Matrix
  | Checklist
  | { type: "heading"; text: string }
  | (Conditional &
      (
        | { type: "text"; text: string }
        | { type: "diff"; label: string; text: string }
        | { type: "table"; rows: readonly (readonly string[])[] }
        | { type: "metric"; label: string; source: string; factor: number; unit: string }
      ))
>;

const validText = (value: unknown): value is string =>
  typeof value === "string" && !!value.trim() && value.length <= 4096;
const validId = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(value);
const only = (value: object, ...keys: string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const rating = (n: number) => Number.isInteger(n) && n >= 1 && n <= 5;

// Blocks can refer only to earlier fields. No source strings, dynamic attributes or callbacks.
export function parse(line: string, fields: ReadonlyMap<string, Control>): Block {
  const b = JSON.parse(line);
  const keys = (...allowed: string[]) => only(b, "type", ...allowed);
  if (b?.when !== undefined) {
    if (!Array.isArray(b.when) || b.when.length !== 2) throw new Error();
    const ref = fields.get(b.when[0]);
    if (ref?.type !== "choice" || !ref.options.includes(b.when[1])) throw new Error();
  }
  switch (b?.type) {
    case "diff":
      if (keys("label", "text", "when") && validText(b.label) && validText(b.text)) return b;
      break;
    case "checklist":
      if (
        keys("label", "items") &&
        validText(b.label) &&
        Array.isArray(b.items) &&
        b.items.length > 0 &&
        b.items.length <= 20 &&
        b.items.every(
          (item: Checklist["items"][number]) =>
            only(item, "id", "label") && validId(item.id) && validText(item.label),
        )
      )
        return b;
      break;
    case "matrix": {
      const choice = fields.get(b.source);
      if (
        keys("source", "rows") &&
        choice?.type === "choice" &&
        Array.isArray(b.rows) &&
        b.rows.length > 0 &&
        b.rows.length <= 12 &&
        b.rows.every(
          (row: Matrix["rows"][number]) =>
            only(row, "id", "label", "weight", "cells") &&
            validId(row.id) &&
            validText(row.label) &&
            (row.weight === 0 || rating(row.weight)) &&
            Array.isArray(row.cells) &&
            row.cells.length === choice.options.length &&
            row.cells.every(
              (cell) =>
                only(cell, "score", "reason") &&
                (cell.score === null || rating(cell.score)) &&
                (validText(cell.reason) || (cell.score === null && cell.reason === "")),
            ),
        )
      )
        return b;
      break;
    }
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
      if (!validId(b.id) || !validText(b.label)) break;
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
      return b;
    }
  }
  throw new Error();
}
