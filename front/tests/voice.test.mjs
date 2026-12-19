import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
});
after(() => vite.close());
const { command, reviewCommand } = await vite.ssrLoadModule("/src/features/voice/commands.ts");
const { parseCall, prepareProgram } = await vite.ssrLoadModule("/src/features/voice/call.ts");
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

test("承認前に全対象を確定し、同じイシューには直前の保存結果の版を使う", async (t) => {
  const post = t.mock.method(api, "POST", async (_path, { body }) => ({
    data: { id: body.id, version: body.version + 2 },
  }));
  const current = {
    ...item,
    status: "todo",
    due: "2026-07-15",
    todos: [{ title: "確認", done: false }],
  };
  const calls = [
    { name: "update_item", args: { target: "current", status: "done", due: "" } },
    { name: "add_todo", args: { target: "#8", title: "配色を確認" } },
    { name: "check_todo", args: { target: "#7", todo: "@1", done: "true" } },
    { name: "add_todo", args: { target: "#7", title: "公開" } },
  ];
  const plan = await prepareProgram(calls, (call) => command(ws, call, current));
  assert.equal(post.mock.callCount(), 0);
  assert.deepEqual(JSON.parse(plan.code), calls);
  assert.match(plan.steps[0].details.join(" "), /やる → 完了.*2026-07-15 → なし/);
  assert.match(plan.steps[1].details.join(" "), /イシュー 8.*配色を確認/);
  assert.match(plan.steps[2].details.join(" "), /未完了 → 完了/);
  calls[0].args.status = "waiting";
  current.todos[0].title = "別の項目";
  const progress = [];
  await plan.apply((n) => progress.push(n));
  assert.deepEqual(progress, [1, 2, 3, 4]);
  assert.deepEqual(
    post.mock.calls.map(({ arguments: [path, { body }] }) => [path, body]),
    [
      ["/api/update", { id: 7, version: 2, status: "done", due: "" }],
      ["/api/update", { id: 8, version: 2, add_todo: "配色を確認" }],
      ["/api/check", { id: 7, version: 4, index: 0, title: "確認", done: true }],
      ["/api/update", { id: 7, version: 6, add_todo: "公開" }],
    ],
  );
});

test("一覧で省略された本文は詳細を取得してから消去の影響を表示する", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: [item] }));
  const listing = { all: () => [{ ...item, body: undefined }] };
  const plan = await prepareProgram(
    [{ name: "update_item", args: { target: "#7", body: "" } }],
    (call) => command(listing, call),
  );
  assert.match(plan.steps[0].details.join(" "), /初稿 → なし/);
  assert.deepEqual(
    post.mock.calls.map((c) => c.arguments[0]),
    ["/api/list"],
  );
});

test("未定義の命令、繰り返し、対象の重複や不明点があれば一部も実行しない", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: {} }));
  const select = t.mock.fn();
  const prepare = (call) => command({ ...ws, select }, call);
  const update = { name: "update_item", args: { target: "#7", status: "done" } };
  const search = { name: "search", args: { query: "配色" } };
  for (const invalid of [
    [],
    "while (true) {}",
    [update, [update]],
    [update, { name: "repeat", args: {} }],
    [update, { name: "update_item", args: { target: "#7", status: "todo" } }],
    [update, { name: "update_item", args: { target: "#8", due: "2026-02-30" } }],
    [update, { name: "archive_item", args: { target: "配色" } }],
    [search, update],
    [update, search],
  ])
    await assert.rejects(prepareProgram(invalid, prepare));
  assert.equal(post.mock.callCount(), 0);
  assert.equal(select.mock.callCount(), 0);
  const display = await prepareProgram([search], prepare);
  display.show();
  assert.equal(select.mock.callCount(), 1);
});

test("多数の命令も一度だけ順に処理し、競合後は後続を実行しない", async (t) => {
  const post = t.mock.method(api, "POST", async (_path, { body }) => {
    if (body.version === 22) return { response: { status: 409 }, error: "版が異なります" };
    return { data: { id: 7, version: body.version + 1 } };
  });
  const calls = Array.from({ length: 30 }, (_, n) => ({
    name: "add_todo",
    args: { target: "#7", title: String(n + 1) },
  }));
  const plan = await prepareProgram(calls, (call) => command(ws, call));
  assert.equal(plan.steps.length, 30);
  const progress = t.mock.fn();
  const first = plan.apply(progress);
  await assert.rejects(plan.apply(progress), /すでに/);
  await assert.rejects(first, /版が異なります/);
  await assert.rejects(plan.apply(progress), /すでに/);
  assert.equal(progress.mock.callCount(), 20);
  assert.deepEqual(
    post.mock.calls.map((c) => c.arguments[1].body.add_todo),
    calls.slice(0, 21).map((call) => call.args.title),
  );
});

test("確認事項の画面でも回答と別のイシューの変更をまとめて確認する", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: { id: 7, version: 3 } }));
  const screen = {
    rows: [{ id: 9, issue_id: 8, question: "公開しますか？", kind: "approval" }],
    title: () => "公開日",
    drafts: new Map(),
    saved: t.mock.fn(),
  };
  const answer = { name: "answer_review", args: { target: "@1", answer: "approve" } };
  const prepare = (call) => command(ws, call, undefined, screen);
  await assert.rejects(
    prepareProgram([answer, { ...answer, args: { ...answer.args, target: "#9" } }], prepare),
  );
  const plan = await prepareProgram(
    [answer, { name: "update_item", args: { target: "#7", status: "done" } }],
    prepare,
  );
  assert.equal(post.mock.callCount(), 0);
  screen.rows.length = 0;
  await plan.apply(() => {});
  assert.deepEqual(
    post.mock.calls.map((c) => [c.arguments[0], c.arguments[1].body.id]),
    [
      ["/api/review/answer", 9],
      ["/api/update", 7],
    ],
  );
});
