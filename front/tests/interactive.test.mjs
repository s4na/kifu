import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readBlocks, blockStream } from "../src/interactive/blocks.ts";
import { readReply, requestBody } from "../src/features/chat/stream.ts";

const option = { type: "choice", id: "method", label: "公開方法", options: ["一括", "段階的"] };
const detail = { type: "text", when: ["method", "段階的"], text: "少しずつ公開します" };
const line = (b) => JSON.stringify(b) + "\n";

test("生成途中の選択欄は残し、後から届いた条件付きの部品だけを追加する", async () => {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const first = Promise.withResolvers();
  const blocks = [];
  const reading = readReply(new Response(readable), (items) => {
    blocks.push(...items);
    first.resolve();
  });
  const encoded = new TextEncoder().encode(line({ delta: line(option) + '{"type":"te' }));
  const split = encoded.indexOf(0xe5) + 1;
  assert.ok(split > 0);
  await writer.write(encoded.slice(0, split));
  await writer.write(encoded.slice(split));
  await first.promise;
  assert.deepEqual(blocks, [option]);
  const original = blocks[0];
  await writer.write(
    new TextEncoder().encode(
      line({ delta: JSON.stringify(detail).slice(11) }) + line({ done: true }),
    ),
  );
  assert.equal(await reading, line(option) + JSON.stringify(detail));
  assert.equal(blocks[0], original);
  assert.deepEqual(blocks, [option, detail]);
});

test("プロンプトの例は確認資料でも同じ部品として読める", () => {
  const prompt = readFileSync(
    new URL("../src/features/chat/protocol.txt", import.meta.url),
    "utf8",
  );
  const sample = prompt
    .split("\n")
    .filter((l) => l.startsWith("{"))
    .join("\n");
  assert.deepEqual(
    readBlocks(sample).map((b) => b.type),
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
    assert.throws(() => readBlocks(body));
  const read = blockStream();
  read(line(option));
  assert.throws(() => read(line({ ...option, label: "別の質問" })));
});

test("通信エラーや完了通知の欠落を成功にしない", async () => {
  const before = line({ delta: line(option) });
  await assert.rejects(
    readReply(new Response(before), () => {}),
    /接続/,
  );
  await assert.rejects(
    readReply(new Response(before + line({ error: "時間切れ" })), () => {}),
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
