import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { createListing } from "../src/app/listing.ts";
import { api } from "../src/api/client.ts";
import { nextSort } from "../src/features/issues/sort.ts";

test("列を変えると昇順から始まり、3 回目で元の順に戻る", () => {
  const asc = nextSort(undefined, "id");
  const desc = nextSort(asc, "id");
  assert.equal(asc.direction, "ascending");
  assert.equal(desc.direction, "descending");
  assert.equal(nextSort(desc, "id"), undefined);
  assert.deepEqual(nextSort(desc, "title"), { column: "title", direction: "ascending" });
});

test("手動の表示順は降順から始まり、次の選択で並べ替えを解除する", () => {
  const desc = nextSort(undefined, "order");
  assert.deepEqual(desc, { column: "order", direction: "descending" });
  assert.equal(nextSort(desc, "order"), undefined);
});

const row = (id, status = "todo") => ({ id, status, title: String(id), kind: "issue", version: 1 });
function listing(mode, items, next) {
  return createListing(
    { screen: "list", current: { mode, query: "tag:UI" }, items, next },
    (message) => assert.equal(message, ""),
  );
}
test("並べ替え前の遅い応答を破棄し、新しい順序で先頭から続きを取得する", async () => {
  const slow = Promise.withResolvers();
  const post = vi.spyOn(api, "POST").mockImplementation(async (_path, { body }) => {
    assert.equal(body.query, "tag:UI");
    if (!body.sort) return slow.promise;
    assert.equal(body.sort, "title");
    return body.offset === 0
      ? { data: { items: [row(3)], next: 1 } }
      : { data: { items: [row(1), row(2)] } };
  });
  const list = listing("list", [row(1)], { "": 2 });
  const first = list.paging.more("");
  assert.equal(list.paging.busy(""), true);
  await list.paging.more("");
  assert.equal(post.mock.calls.length, 1);
  await list.sortBy("title");
  slow.resolve({ data: { items: [row(2)] } });
  await first;
  await list.paging.more("");
  assert.deepEqual(
    list.issues().map((i) => i.id),
    [3, 1, 2],
  );
  assert.equal(list.hasMore(), false);
});

test("かんばんのエラーは列ごとに再試行でき、読み込み済みの行は重複しない", async () => {
  let failed = false;
  const post = vi.spyOn(api, "POST").mockImplementation(async (_path, { body }) => {
    assert.equal(body.offset, 1);
    if (body.status === "todo" && !failed) {
      failed = true;
      throw new Error("connection lost");
    }
    return { data: { items: [body.status === "todo" ? row(3) : row(4, "done")] } };
  });
  const board = listing("kanban", [row(1), row(2, "done")], { todo: 3, done: 4 });
  await Promise.all([board.paging.more("todo"), board.paging.more("done")]);
  assert.equal(board.paging.failed("todo"), true);
  assert.equal(board.paging.next("todo"), 3);
  await board.paging.more("todo");
  await board.paging.more("done");
  assert.equal(post.mock.calls.length, 3);
  assert.deepEqual(
    board.issues().map((i) => i.id),
    [1, 2, 4, 3],
  );
  assert.equal(board.hasMore(), false);
});

test("続きに表示済みの行が含まれたら再取得し、失敗時は手動で再試行する", async () => {
  let offline = true;
  const reports = [];
  const list = createListing(
    { screen: "list", current: { mode: "list" }, items: [row(1)], next: { "": 2 } },
    (message) => reports.push(message),
  );
  vi.spyOn(api, "POST").mockImplementation(async (_path, { body }) => {
    if (body.offset === 1) return { data: { items: [row(2), row(1)] } };
    if (offline) throw new Error("offline");
    return { data: { items: [row(3)], next: 2 } };
  });
  await list.paging.more("");
  assert.equal(list.paging.failed(""), true);
  assert.deepEqual(list.issues(), [row(1)]);
  offline = false;
  await list.paging.more("");
  assert.equal(list.paging.failed(""), false);
  await list.paging.more("");
  assert.deepEqual(list.issues(), [row(3), row(2), row(1)]);
  assert.deepEqual(reports, ["offline", ""]);
});
