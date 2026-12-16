import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());
const { command, reviewCommand } = await vite.ssrLoadModule("/src/features/voice/commands.ts");
const { parseCall } = await vite.ssrLoadModule("/src/features/voice/call.ts");
const { api } = await vite.ssrLoadModule("/src/api/client.ts");
const item = { id: 7, version: 2, kind: "issue", title: "配色", body: "初稿" };
const ws = { all: () => [item, { ...item, id: 8 }] };

test("候補に含まれる実行方法や未定義の操作、引数を拒否する", () => {
  const args = { target: "#7", status: "done" };
  for (const call of [
    null,
    { name: "constructor", args },
    { name: "update_item", args, kind: "display" },
    { name: "update_item", args: { ...args, id: "1" } },
    { name: "update_item", args: { target: null } },
    { name: "search", args: { query: {} } },
  ])
    assert.throws(() => parseCall(call));
});

test("検索は表示を変え、更新は確認した対象と版で一度だけ送る", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: {} }));
  const select = t.mock.fn();
  const search = await command(
    { ...ws, select },
    parseCall({ name: "search", args: { query: "配色" } }),
  );
  assert.equal(search.kind, "display");
  search.show();
  assert.equal(select.mock.calls[0].arguments[1], "配色");
  const update = (target) =>
    command(ws, parseCall({ name: "update_item", args: { target, status: "done", body: null } }));
  await assert.rejects(update("配色"));
  await assert.rejects(update("current"));
  const plan = await update("#7");
  assert.equal(plan.kind, "change");
  assert.match(plan.details.join(" "), /イシュー 7.*配色.*完了/);
  assert.equal(post.mock.callCount(), 0);
  await plan.apply();
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments, [
    "/api/update",
    { body: { id: 7, version: 2, status: "done" } },
  ]);
});

test("音声操作は明示した本文の消去とTodoの追加だけを送る", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: {} }));
  const current = { ...item, version: 3, body: "更新済み" };
  const clear = await command(
    ws,
    parseCall({ name: "update_item", args: { target: "current", body: "" } }),
    current,
  );
  const add = await command(
    ws,
    parseCall({ name: "add_todo", args: { target: "#7", title: "確認" } }),
    current,
  );
  assert.equal(post.mock.callCount(), 0);
  await clear.apply();
  await add.apply();
  assert.deepEqual(
    post.mock.calls.map((call) => call.arguments),
    [
      ["/api/update", { body: { id: 7, version: 3, body: "" } }],
      ["/api/update", { body: { id: 7, version: 3, add_todo: "確認" } }],
    ],
  );
});

test("表示順で確認事項を選び、選択肢の原文と理由を確認後に送る", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: {} }));
  const choice = {
    id: 3,
    issue_id: 7,
    question: "配色は？",
    kind: "choice",
    options: ["白", "青  と白"],
  };
  const screen = {
    rows: [{ ...choice, id: 5, answered_at: "2026-01-01" }, choice],
    drafts: new Map(),
    title: () => "配色",
    saved: t.mock.fn(),
    conflict: t.mock.fn(),
  };
  const answer = (target, answer, reason = null) =>
    reviewCommand(
      parseCall({
        name: "answer_review",
        args: { target, answer, reason },
      }),
      screen,
    );
  assert.throws(() => answer("@1", "@1"));
  assert.throws(() => answer("@2", "@3"));
  assert.throws(() => answer("current", "@1"));
  const draft = new FormData();
  draft.set("answer", "青  と白");
  draft.set("reason", "読みやすい");
  screen.drafts.set(choice.id, draft);
  assert.throws(() => answer("@2", "@1"));
  assert.throws(() => answer("@2", "@2", "別の理由"));
  const plan = answer("@2", "@2");
  assert.equal(plan.kind, "change");
  assert.match(plan.details.join(" "), /確認 3.*青  と白.*読みやすい/);
  assert.equal(post.mock.callCount(), 0);
  await plan.apply();
  assert.deepEqual(post.mock.calls[0].arguments, [
    "/api/review/answer",
    { body: { id: 3, answer: "青  と白", reason: "読みやすい" } },
  ]);
  post.mock.mockImplementation(async () => ({ response: { status: 409 }, error: "回答済み" }));
  await assert.rejects(answer("@2", "@2").apply(), /回答済み/);
  assert.equal(screen.conflict.mock.calls[0].arguments[0].id, choice.id);
});
