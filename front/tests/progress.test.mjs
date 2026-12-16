import assert from "node:assert/strict";
import { test } from "node:test";
import { projectProgress } from "../src/features/initiatives/progress.ts";

test("イニシアチブ内の各プロジェクトで、サブイシューを含む完了数を集計する", () => {
  const first = { id: 2, kind: "project", parent_id: 1 };
  const empty = { ...first, id: 3 };
  const rows = [
    first,
    empty,
    { ...first, id: 4, archived_at: "past" },
    { ...first, id: 5, parent_id: 9 },
    { kind: "issue", id: 6, parent_id: 2, status: "done" },
    { kind: "issue", id: 7, parent_id: 6, status: "todo", todos: [{ done: true }] },
    { kind: "issue", id: 8, parent_id: 7, status: "done", archived_at: "past" },
    { kind: "issue", id: 10, parent_id: 8, status: "done" },
    { kind: "issue", id: 11, parent_id: 5, status: "done" },
  ];
  assert.deepEqual(projectProgress(rows, 1), [
    { project: first, done: 2, total: 3 },
    { project: empty, done: 0, total: 0 },
  ]);
  assert.deepEqual(projectProgress(rows, 12), []);
});
