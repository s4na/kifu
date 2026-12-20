import type { Block, Control, Matrix } from "./blocks.ts";
import type { Values } from "./model.ts";

export const weights = ["0", "1", "2", "3", "4", "5"];
export const ratings = ["", "1", "2", "3", "4", "5"];
export const checks = ["", "OK", "NG"];

// A dot cannot occur in a user-defined ID, so a score never shadows another field.
export function* controls(block: Block): Generator<Control> {
  if ("id" in block) yield block;
  if (block.type === "matrix") {
    for (const row of block.rows) {
      yield { type: "select", id: row.id, value: String(row.weight), options: weights };
      for (const [i, cell] of row.cells.entries())
        yield {
          type: "select",
          id: row.id + "." + i,
          value: String(cell.score ?? ""),
          options: ratings,
        };
    }
  }
  if (block.type === "checklist") {
    for (const item of block.items)
      yield { type: "select", id: item.id, value: "", options: checks };
  }
}

export function scoreMatrix(matrix: Matrix, values: Values) {
  const active = matrix.rows.filter((row) => Number(values.get(row.id)) > 0);
  const max = active.reduce((sum, row) => sum + Number(values.get(row.id)) * 5, 0);
  const points = matrix.rows[0].cells.map((_, i) => {
    if (!max) return null;
    let sum = 0;
    for (const row of active) {
      const score = values.get(row.id + "." + i);
      if (!score) return null;
      sum += Number(score) * Number(values.get(row.id));
    }
    return sum;
  });
  return { points, max };
}
