import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { createSurface, scoreMatrix } from "../src/interactive/index.ts";
import { comparisonBlocks, decisionSummary, lines } from "../src/features/reviews/decision.ts";
import { readReply, requestBody } from "../src/features/chat/stream.ts";

const option = { type: "choice", id: "method", label: "公開方法", options: ["一括", "段階的"] };
const detail = { type: "text", when: ["method", "段階的"], text: "少しずつ公開します" };
const line = (b) => JSON.stringify(b) + "\n";

test("生成途中の選択欄は残し、後から届いた条件付きの部品だけを追加する", async () => {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const first = Promise.withResolvers();
  const ui = createSurface();
  ui.subscribe(() => first.resolve());
  const reading = readReply(new Response(readable), ui);
  const encoded = new TextEncoder().encode(line({ delta: line(option) + '{"type":"te' }));
  const split = encoded.indexOf(0xe5) + 1;
  assert.ok(split > 0);
  await writer.write(encoded.slice(0, split));
  await writer.write(encoded.slice(split));
  // 読み込みが失敗した場合は、通知を待ち続けずその場でエラーを受け取る。
  await Promise.race([first.promise, reading]);
  assert.deepEqual(ui.blocks, [option]);
  ui.setValue("method", "段階的");
  const original = ui.blocks[0];
  await writer.write(
    new TextEncoder().encode(
      line({ delta: JSON.stringify(detail).slice(11) }) + line({ done: true }),
    ),
  );
  assert.equal(await reading, line(option) + JSON.stringify(detail));
  assert.equal(ui.blocks[0], original);
  assert.equal(ui.values.get("method"), "段階的");
  assert.deepEqual(ui.blocks, [option, detail]);
});

test("プロンプトの例は確認資料でも同じ部品として読める", () => {
  const prompt = readFileSync(new URL("../src/interactive/protocol.txt", import.meta.url), "utf8");
  const sample = prompt
    .split("\n")
    .filter((l) => l.startsWith("{"))
    .join("\n");
  assert.deepEqual(
    createSurface(sample).blocks.map((b) => b.type),
    [
      "heading",
      "choice",
      "matrix",
      "text",
      "diff",
      "checklist",
      "table",
      "slider",
      "metric",
      "input",
    ],
  );
});

test("未許可の処理、未定義の参照、入力の上書きや上限超過を拒む", () => {
  assert.equal(createSurface(line({ type: "text", text: "例" }).repeat(64)).blocks.length, 64);
  for (const body of [
    line({ type: "html", text: "<button>実行</button>" }),
    line({ ...option, onClick: "実行" }),
    line(option) + line(option),
    line({ ...option, options: ["一括", "一括"] }),
    line(detail),
    line(option) + line({ ...detail, when: ["method", "未登録"] }),
    line({ type: "table", rows: [["1"], ["2", "3"]] }),
    line({ type: "slider", id: "n", label: "人数", min: 1, max: 5, value: 10 }),
    line({ type: "metric", source: "n", label: "工数", unit: "時間", factor: 2 }),
    line({ type: "text", text: "例" }).repeat(65),
    line({ type: "text", text: "あ".repeat(22000) }),
    "{",
  ])
    assert.throws(() => createSurface(body));
  const ui = createSurface();
  ui.write(line(option));
  assert.throws(() => ui.write(line({ ...option, label: "別の質問" })));
});

test("選択肢は2〜12件とし、空白や改行を含む不正な候補を拒否する", () => {
  const choices = (options) => createSurface([{ ...option, options }]);
  const twelve = Array.from({ length: 12 }, (_, i) => "候補" + i);
  assert.deepEqual(choices(twelve).blocks[0].options, twelve);
  for (const options of [["A"], [...twelve, "追加"], ["A", " B"], ["A", "B\nC"]]) {
    assert.throws(() => choices(options));
  }
});

test("入力欄は英字で始まる32文字以内のIDと空白だけでないラベルを受け付ける", () => {
  const input = { type: "input", id: "a" + "_0".repeat(15) + "Z", label: "補足" };
  assert.deepEqual(createSurface([input]).blocks, [input]);
  for (const invalid of [
    { id: "0a" },
    { id: "a!" },
    { id: input.id + "x" },
    { label: "　" },
    { value: "初期値" },
  ]) {
    assert.throws(() => createSurface([{ ...input, ...invalid }]));
  }
});

test("通信エラーや完了通知の欠落を成功にしない", async () => {
  const before = line({ delta: line(option) });
  await assert.rejects(readReply(new Response(before), createSurface()), /接続/);
  await assert.rejects(
    readReply(new Response(before + line({ error: "時間切れ" })), createSurface()),
    /時間切れ/,
  );
});

test("履歴は直近10往復を上限に、長い場合も質問と回答を対で除く", () => {
  const pair = [
    { role: "user", text: "質問" },
    { role: "assistant", text: "回答" },
  ];
  const history = Array.from({ length: 12 }, () => pair).flat();
  assert.equal(JSON.parse(requestBody(history, "新規")).messages.length, 21);
  const large = [{ role: "user", text: "本".repeat(90000) }, pair[1], ...pair];
  assert.deepEqual(JSON.parse(requestBody(large, "次へ")).messages, [
    ...pair,
    { role: "user", text: "次へ" },
  ]);
  assert.throws(() => requestBody([], "本".repeat(90000)));
});

test("入力値は画面ごとに独立し、定義の共有や復元には含まれない", () => {
  const slider = { type: "slider", id: "n", label: "人数", min: 1, max: 8, value: 2 };
  const input = { type: "input", id: "memo", label: "補足" };
  const source = [option, slider, input, detail];
  const a = createSurface(source);
  const b = createSurface(source);
  const changes = [];
  const stop = a.subscribe(() => changes.push(a.values));
  a.setValue("method", "一括");
  a.setValue("n", 4);
  a.setValue("memo", "下書き");
  stop();
  a.setValue("n", 5);
  assert.equal(changes.length, 3);
  assert.equal(changes[0].get("n"), "2");
  assert.equal(changes.at(-1).get("n"), "4");
  assert.equal(a.values.get("n"), "5");
  assert.equal(b.values.get("n"), "2");
  assert.deepEqual(a.blocks, source);
  const restored = createSurface(a.serialize());
  assert.deepEqual(restored.blocks, source);
  assert.deepEqual(restored.values, b.values);
  assert.equal(restored.values.get("memo"), "");
  assert.equal(restored.values.get("method"), "");
  a.values.clear();
  assert.equal(a.values.get("memo"), "下書き");
  assert.throws(() => a.blocks[0].options.push("追加"));
  for (const [id, value] of [
    ["method", "未登録"],
    ["n", 3.5],
    ["n", 9],
    ["memo", "a\nb"],
    ["other", "a"],
  ]) {
    assert.throws(() => a.setValue(id, value));
  }
});

test("不正な入力片や完了後の追記は拒否し、表示済みの部品は操作できる", () => {
  const ui = createSurface();
  ui.write(line(option));
  assert.throws(() => ui.write(line({ ...option, id: "second" }) + "invalid\n"));
  assert.deepEqual(ui.blocks, [option]);
  assert.throws(() => ui.setValue("second", "一括"));
  assert.throws(() => ui.write(line(detail)));
  assert.throws(() => ui.finish());
  ui.setValue("method", "一括");
  assert.equal(ui.values.get("method"), "一括");
  const complete = createSurface();
  complete.finish(JSON.stringify(option));
  assert.throws(() => complete.write(line(detail)));
  assert.throws(() => complete.finish());
  assert.throws(() => createSurface().finish());
});

test("64 KiB 境界の文字列は絵文字の途中で区切っても一括入力と同じになる", () => {
  const raw = line({ type: "text", text: "📚" });
  const body = " ".repeat(65536 - Buffer.byteLength(raw)) + raw;
  const ui = createSurface();
  ui.write(body.slice(0, body.indexOf("📚") + 1));
  ui.finish(body.slice(body.indexOf("📚") + 1));
  assert.deepEqual(ui.blocks, createSurface(body).blocks);
  assert.throws(() => createSurface(body + " "));
});

test("指数表記が保存時に展開されても、64 KiB 以内で復元できる定義だけを受け付ける", () => {
  const slider = '{"type":"slider","id":"n","label":"人数","min":0,"max":1e6,"value":1}\n';
  const table = (size) => JSON.stringify({ type: "table", rows: [["列"], ["a".repeat(size)]] });
  const size = 65536 - Buffer.byteLength(slider + table(0));
  const ui = createSurface();
  ui.write(slider);
  assert.throws(() => ui.finish(table(size)), /大きすぎ/);
  assert.equal(ui.blocks.length, 1);
  const exact = createSurface(slider + table(size - 4));
  assert.equal(Buffer.byteLength(exact.serialize()), 65536);
  assert.deepEqual(createSurface(exact.serialize()).blocks, exact.blocks);
});

test("評価を変えても案は自動選択されず、評価が欠けた案だけ合計を保留する", () => {
  const blocks = comparisonBlocks(
    "方式",
    lines(" 一括 \n\n段階的"),
    "影響の小ささ\n手軽さ",
    "復旧テスト",
  );
  const [choice, matrix, checks] = blocks;
  const ui = createSurface();
  ui.write(line(choice) + line(matrix));
  const scores = () => scoreMatrix(matrix, ui.values);
  assert.deepEqual(scores(), { points: [null, null], max: 10 });
  ui.setValue("axis0", 3);
  ui.setValue("axis0.0", 1);
  ui.setValue("axis0.1", 5);
  ui.setValue("axis1.0", 5);
  assert.deepEqual(scores(), { points: [8, null], max: 20 });
  ui.setValue("axis1.1", 2);
  assert.deepEqual(scores(), { points: [8, 17], max: 20 });
  assert.equal(ui.values.get("plan"), "");
  ui.setValue("plan", "段階的");
  ui.setValue("axis0", 0);
  assert.deepEqual(scores(), { points: [5, 2], max: 5 });
  ui.setValue("axis0.0", "");
  ui.finish(line(checks));
  assert.deepEqual(scores(), { points: [5, 2], max: 5 });
  assert.equal(ui.values.get("plan"), "段階的");
  ui.setValue("axis1", 0);
  assert.deepEqual(scores(), { points: [null, null], max: 0 });
  assert.throws(() => ui.setValue("axis0.1", 0));
  assert.throws(() => ui.setValue("axis1", 6));
  assert.throws(() => ui.setValue("check0", "承認"));
  assert.throws(() => {
    ui.blocks[1].rows[0].cells[0].score = 1;
  });
});

test("判断材料は評価と確認状況だけを記録し、共有画面には依頼時の初期値だけを残す", () => {
  const ui = createSurface([
    ...comparisonBlocks("方式", ["一括", "段階的"], "保守性", "復旧テスト\n監視"),
    { type: "input", id: "secret", label: "個人メモ" },
    { type: "diff", label: "設定変更", text: "- old\n+ example", when: ["plan", "段階的"] },
  ]);
  const original = ui.serialize();
  ui.setValue("axis0.1", 4);
  ui.setValue("check0", "NG");
  ui.setValue("secret", "下書き");
  const summary = decisionSummary(ui.blocks, ui.values);
  assert.match(summary, /段階的　4\/5/);
  assert.match(summary, /NG　復旧テスト/);
  assert.match(summary, /未確認　監視/);
  assert.doesNotMatch(summary, /個人メモ|下書き|example/);
  assert.equal(ui.serialize(), original);
  assert.equal(createSurface(original).values.get("check0"), "");
});

test("比較表と確認項目のID重複、候補のずれ、不正な評価、初期チェックや実行指定を拒否する", () => {
  const [plan, matrix, checks] = comparisonBlocks("方式", ["一括", "段階的"], "保守性", "復旧確認");
  const row = matrix.rows[0];
  const cell = { score: 2, reason: "段階ごとに確認" };
  const withRow = (props) => ({ ...matrix, rows: [{ ...row, ...props }] });
  for (const block of [
    { ...matrix, source: "missing" },
    { ...matrix, rows: [] },
    withRow({ id: plan.id }),
    withRow({ weight: -1 }),
    withRow({ cells: [cell] }),
    withRow({ cells: [cell, { ...cell, score: 6 }] }),
    withRow({ cells: [cell, { ...cell, reason: "" }] }),
    withRow({ cells: [cell, { ...cell, run: "deploy" }] }),
    { ...checks, items: [checks.items[0], checks.items[0]] },
    { ...checks, items: [{ ...checks.items[0], checked: true }] },
    { type: "diff", text: "- old", label: "設定", when: ["plan", "不明"] },
    { type: "diff", text: "+ new", label: "設定", onClick: "run" },
  ])
    assert.throws(() => createSurface([plan, block]));
  assert.throws(() => createSurface([plan, matrix, { ...option, id: "axis0" }]));
  assert.throws(() => comparisonBlocks("方式", ["同じ", "同じ"], "速度", ""));
});
