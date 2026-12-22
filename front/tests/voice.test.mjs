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

test("音声操作は明示した本文の消去とTODOの追加だけを送る", async (t) => {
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

test("判断材料の添付を選んだときだけ音声回答の確認と送信に同じ内容を使う", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: {} }));
  const draft = new FormData();
  draft.set("reason", "復旧が容易");
  draft.set("ui.note", "手元のメモ");
  const screen = {
    rows: [{ id: 9, issue_id: 8, question: "公開しますか？", kind: "approval" }],
    title: () => "公開日",
    drafts: new Map([[9, draft]]),
    saved: t.mock.fn(),
  };
  const plan = () =>
    reviewCommand({ name: "answer_review", args: { target: "@1", answer: "approve" } }, screen);
  assert.ok(plan().details.includes("理由　復旧が容易"));
  draft.set("decision", "OK　切り戻しを検証した");
  const answer = plan();
  const reason = "復旧が容易\n\nOK　切り戻しを検証した";
  assert.ok(answer.details.includes("理由　" + reason));
  assert.equal(post.mock.callCount(), 0);
  await answer.apply();
  assert.equal(post.mock.calls[0].arguments[1].body.reason, reason);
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

const create = (kind, title, parent = null) => ({
  name: "create_item",
  args: { kind, title, parent },
});
const move = (target, parent) => ({ name: "update_item", args: { target, parent } });

test("親、兄弟、孫を許可後に作成し、同名の既存項目ではなく各保存結果の番号で結ぶ", async (t) => {
  const ids = [41, 98, 201, 360, 470];
  const post = t.mock.method(api, "POST", async (path, { body }) => {
    assert.equal(path, "/api/save");
    return { data: { ...body, id: ids.shift() } };
  });
  const plan = await prepareProgram(
    [
      create("initiative", "読書推進"),
      create("project", "読書会", "$1"),
      create("issue", "配色", "$2"),
      create("issue", "見本", "$3"),
      create("issue", "会場", "$2"),
    ],
    (call) => command(ws, call),
  );
  assert.equal(post.mock.callCount(), 0);
  assert.deepEqual(
    plan.hierarchy.map(({ depth }) => depth),
    [0, 1, 2, 3, 2],
  );
  assert.match(plan.hierarchy[3].label, /イシュー 新規 \$4.*見本/);
  assert.match(plan.steps[3].details.join(" "), /親.*新規 \$3.*配色/);
  assert.deepEqual(JSON.parse(plan.code)[3], create("issue", "見本", "$3"));
  await plan.apply(() => {});
  assert.deepEqual(
    post.mock.calls.map((c) => c.arguments[1].body.parent_id),
    [undefined, 41, 98, 201, 98],
  );
});

test("既存プロジェクトの移動と改名では、未読込の子孫と移動前後の親を確認する", async (t) => {
  const old = { ...item, id: 1, kind: "initiative", title: "旧企画" };
  const project = { ...item, id: 2, kind: "project", title: "読書会", parent_id: 1 };
  const issues = [
    { ...item, parent_id: 2 },
    { ...item, id: 8, title: "見本", parent_id: 7 },
  ];
  const post = t.mock.method(api, "POST", async (path, { body }) => {
    if (path === "/api/overview") return { data: { items: [old, project, ...issues] } };
    return { data: { ...body, id: body.id ?? 99, version: 3 } };
  });
  const prepare = (call) => command({ all: () => [old, project] }, call);
  const plan = await prepareProgram(
    [
      create("initiative", "新企画"),
      { name: "update_item", args: { target: "#2", title: "春の読書会", parent: "$1" } },
    ],
    prepare,
  );
  assert.deepEqual(
    post.mock.calls.map((c) => c.arguments[0]),
    ["/api/overview"],
  );
  assert.match(plan.steps[1].details.join(" "), /旧企画 → .*新企画/);
  assert.deepEqual(
    plan.hierarchy.map(({ depth, label }) => [depth, label.split("　").at(-1)]),
    [
      [0, "新企画"],
      [1, "春の読書会"],
      [2, "配色"],
      [3, "見本"],
    ],
  );
  await plan.apply(() => {});
  assert.deepEqual(post.mock.calls.at(-1).arguments, [
    "/api/update",
    { body: { id: 2, version: 2, parent_id: 99, title: "春の読書会" } },
  ]);
});

test("現在の親を使って作成でき、移動では各保存時点での循環を拒否する", async (t) => {
  const project = { ...item, kind: "project", id: 1, title: "読書会" };
  const root = { ...item, parent_id: 1 };
  const child = { ...item, id: 8, parent_id: 7 };
  const leaf = { ...item, id: 9, parent_id: 8 };
  const items = [project, root, child, leaf];
  const prepare = (call) => command({ all: () => items, orderScope: "project:1" }, call);
  const post = t.mock.method(api, "POST", async (path, { body }) =>
    path === "/api/overview"
      ? { data: { items } }
      : { data: { ...body, id: body.id ?? 51, version: 3 } },
  );
  const createPlan = await prepareProgram([create("issue", "告知", "current")], prepare);
  assert.match(createPlan.hierarchy[0].label, /読書会/);
  for (const calls of [
    [move("#7", "#9"), move("#8", "0")],
    [create("issue", "子", "#7"), move("#7", "$1")],
    [move("#8", "0"), move("#7", "#8"), move("#8", "#7")],
    [move("#9", "#7"), move("#7", "#9")],
  ])
    await assert.rejects(prepareProgram(calls, prepare), /循環|重複/);
  assert.ok(post.mock.calls.every((c) => c.arguments[0] === "/api/overview"));
  const plan = await prepareProgram([move("#8", "0"), move("#7", "#9")], prepare);
  assert.deepEqual(
    plan.hierarchy.map((r) => r.depth),
    [0, 1, 2],
  );
  await plan.apply(() => {});
  assert.deepEqual(
    post.mock.calls.slice(-2).map((c) => c.arguments[1].body.parent_id),
    [0, 9],
  );
});

test("後続の親、作成以外の参照、種類違い、親の保存失敗では子を書き込まない", async (t) => {
  const post = t.mock.method(api, "POST", async () => ({ data: {} }));
  const prepare = (call) => command(ws, call);
  const parent = create("project", "読書会");
  const child = create("issue", "会場", "$1");
  for (const calls of [
    [child, parent],
    [create("issue", "会場", "$2"), parent],
    [parent, create("issue", "会場", "$0")],
    [parent, create("project", "別企画", "$1")],
    [create("view", "一覧"), child],
    [move("#7", "0"), child],
    [parent, move("$1", "0")],
    [create("initiative", "新企画"), child],
  ])
    await assert.rejects(prepareProgram(calls, prepare));
  assert.equal(post.mock.callCount(), 0);
  const plan = await prepareProgram([parent, child], prepare);
  await assert.rejects(
    plan.apply(() => {}),
    /番号と種類/,
  );
  assert.equal(post.mock.callCount(), 1);
});

test("許可待ちの間に移動する子孫が増えたり作成先の所属が変わったりしたら、最初の保存前に止める", async (t) => {
  const project = { ...item, id: 1, kind: "project", title: "読書会" };
  const items = [project, item];
  const prepare = (call) => command({ all: () => items }, call);
  const post = t.mock.method(api, "POST", async (path, { body }) => {
    if (path === "/api/overview") return { data: { items } };
    if (path === "/api/list") return { data: items.filter((i) => i.id === body.id) };
    throw new Error("保存は許可されていない");
  });
  const movePlan = await prepareProgram(
    [create("initiative", "読書推進"), move("#1", "$1")],
    prepare,
  );
  items.push({ ...item, id: 8, parent_id: 1 });
  await assert.rejects(
    movePlan.apply(() => {}),
    /親子関係が変更/,
  );
  const addPlan = await prepareProgram([create("issue", "準備", "#7")], prepare);
  items[1] = { ...item, parent_id: 1, version: 3 };
  await assert.rejects(
    addPlan.apply(() => {}),
    /親子関係が変更/,
  );
  assert.deepEqual(
    post.mock.calls.map((c) => c.arguments[0]),
    ["/api/overview", "/api/overview", "/api/list", "/api/list"],
  );
});
