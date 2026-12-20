import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSurface } from "../src/interactive/index.ts";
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
  await first.promise;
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
    ["heading", "choice", "text", "table", "slider", "metric", "input"],
  );
});

test("未許可の処理、未定義の参照、入力の上書きや上限超過を拒む", () => {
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
