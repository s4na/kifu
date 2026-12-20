import { scoreMatrix, type Block, type Values } from "../../interactive/index.ts";

export const lines = (text: string) =>
  text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

export function withDecision(reason: string, summary: string) {
  return [reason.trim(), summary].filter(Boolean).join("\n\n");
}

export function comparisonBlocks(
  question: string,
  options: string[],
  axes: string,
  checks: string,
): Block[] {
  if (options.length < 2 || options.length > 12 || new Set(options).size !== options.length)
    throw new Error("異なる選択肢を2〜12件入力してください。");
  const rows = lines(axes);
  const items = lines(checks);
  if (!rows.length || rows.length > 12 || items.length > 20)
    throw new Error("評価軸は1〜12件、確認項目は20件以内で入力してください。");
  if (new Set(rows).size !== rows.length || new Set(items).size !== items.length)
    throw new Error("同じ評価軸や確認項目を複数回指定することはできません。");
  const blocks: Block[] = [
    { type: "choice", id: "plan", label: question.trim() || "比較する案", options },
    {
      type: "matrix",
      source: "plan",
      rows: rows.map((label, i) => ({
        id: "axis" + i,
        label,
        weight: 1,
        cells: options.map(() => ({ score: null, reason: "" })),
      })),
    },
  ];
  if (items.length)
    blocks.push({
      type: "checklist",
      label: "確認項目",
      items: items.map((label, i) => ({ id: "check" + i, label })),
    });
  return blocks;
}

// Only explicitly scored comparisons and checks belong in a decision record.
// Never copy free text, generated instructions, or the contents of a diff.
export function decisionSummary(blocks: readonly Block[], values: Values) {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.type === "matrix") {
      const choice = blocks.find((b) => "id" in b && b.id === block.source);
      if (choice?.type !== "choice") continue;
      const { points, max } = scoreMatrix(block, values);
      lines.push(choice.label + "（参考点）");
      for (const [i, name] of choice.options.entries()) {
        const total = !max ? "重みなし" : points[i] === null ? "未評価あり" : points[i] + "/" + max;
        const scores = block.rows.map((row) => values.get(row.id + "." + i) || "未評価");
        lines.push(name + "　" + total + "（" + scores.join("・") + "）");
      }
      lines.push(
        "評価順と重み　" + block.rows.map((r) => r.label + " × " + values.get(r.id)).join("・"),
      );
    }
    if (block.type === "checklist") {
      lines.push(block.label);
      for (const item of block.items)
        lines.push((values.get(item.id) || "未確認") + "　" + item.label);
    }
  }
  return lines.join("\n");
}
