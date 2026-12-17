export const columns = [
  ["id", "ID"],
  ["title", "タイトル"],
  ["status", "ステータス"],
  ["todos", "Todo"],
  ["tags", "タグ"],
  ["priority", "優先度"],
  ["assignments", "担当者"],
  ["hours", "実績工数"],
  ["due", "期限"],
] as const;
export type Column = (typeof columns)[number][0];
export type Sort = { column: Column; direction: "ascending" | "descending" };

export function nextSort(current: Sort | undefined, column: Column): Sort | undefined {
  if (current?.column !== column) return { column, direction: "ascending" };
  if (current.direction === "ascending") return { column, direction: "descending" };
}
