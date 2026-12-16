import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSort, sortedIssues } from "../src/features/issues/sort.ts";
import { tree } from "../src/features/issues/tree.ts";

test("列を変えると昇順から始まり、3 回目で元の順に戻る", () => {
  const asc = nextSort(undefined, "id");
  const desc = nextSort(asc, "id");
  assert.equal(asc.direction, "ascending");
  assert.equal(desc.direction, "descending");
  assert.equal(nextSort(desc, "id"), undefined);
  assert.deepEqual(nextSort(desc, "title"), { column: "title", direction: "ascending" });
});

test("数値順に並べても子は親の直後に残り、元の配列は変わらない", () => {
  const rows = [{ id: 10 }, { id: 2 }, { id: 12, parent_id: 2 }, { id: 3, parent_id: 2 }];
  const sorted = sortedIssues(rows, { column: "id", direction: "ascending" }, []);
  assert.deepEqual(
    tree(sorted).map(({ item }) => item.id),
    [2, 3, 12, 10],
  );
  assert.deepEqual(
    rows.map((row) => row.id),
    [10, 2, 12, 3],
  );
});

test("Todo は完了率、ステータスは列順で比較し、未設定の期限は降順でも末尾に置く", () => {
  const rows = [
    { id: 1, status: "todo", todos: [{ done: true }, { done: false }] },
    { id: 2, status: "done", due: "2026-01-10" },
    { id: 3, status: "todo", due: "2026-01-02", todos: [{ done: true }] },
  ];
  const ids = (column, direction) =>
    sortedIssues(rows, { column, direction }, ["todo", "done"]).map((row) => row.id);
  assert.deepEqual(ids("todos", "descending"), [3, 1, 2]);
  assert.deepEqual(ids("due", "descending"), [2, 3, 1]);
  assert.deepEqual(ids("status", "ascending"), [1, 3, 2]);
});

test("工数は担当者全員の合計で並べ、未割り当ては末尾に置く", () => {
  const rows = [
    {
      id: 1,
      assignments: [
        { user: "アオ", hours: 2 },
        { user: "ミドリ", hours: 1.5 },
      ],
    },
    { id: 2 },
    { id: 3, assignments: [{ user: "スミレ", hours: 3 }] },
  ];
  assert.deepEqual(
    sortedIssues(rows, { column: "hours", direction: "ascending" }, []).map((row) => row.id),
    [3, 1, 2],
  );
  assert.deepEqual(
    sortedIssues(rows, { column: "hours", direction: "descending" }, []).map((row) => row.id),
    [1, 3, 2],
  );
});
