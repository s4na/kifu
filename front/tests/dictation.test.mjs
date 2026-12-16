import assert from "node:assert/strict";
import { test } from "node:test";
import { dictation } from "../src/features/voice/dictation.ts";
const speech = new Int16Array(1200).fill(1200);
const quiet = new Int16Array(1200);
test("文字起こし中の続きと確定直前の音声を順に処理する", async () => {
  const calls = [],
    results = [];
  let release;
  const queue = dictation(
    async (audio) => {
      calls.push(audio.length);
      if (calls.length === 1)
        await new Promise((resolve) => {
          release = resolve;
        });
      return String(calls.length);
    },
    (text) => results.push(text),
    assert.fail,
  );
  for (let n = 0; n < 60; n++) queue.push(speech);
  queue.push(speech);
  for (let n = 0; n < 8; n++) queue.push(quiet);
  queue.push(speech);
  const done = queue.finish();
  assert.deepEqual(calls, [72000]);
  release();
  await done;
  assert.deepEqual(calls, [72000, 12000]);
  assert.deepEqual(results, ["1", "2"]);
});
test("無音は送らず、ひと息ついたところで変換する", async () => {
  const calls = [];
  const queue = dictation(
    async (audio) => {
      calls.push(audio.length);
      return "文";
    },
    () => {},
    assert.fail,
  );
  for (let n = 0; n < 100; n++) queue.push(quiet);
  assert.equal(calls.length, 0);
  queue.push(speech);
  for (let n = 0; n < 8; n++) queue.push(quiet);
  assert.equal(calls.length, 1);
  await queue.finish();
  assert.equal(calls.length, 1);
});
