import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { connectionConfig } from "../src/features/collaboration/ice.ts";
import { sharedBody } from "../src/features/collaboration/document.ts";

test("同じ保存版からの同時編集を統合し、途中参加でも本文を重複させない", () => {
  const a = sharedBody("調査🍊"),
    b = sharedBody("調査🍊"),
    c = sharedBody("調査🍊");
  a.edit("事前調査🍊");
  b.edit("調査🍋");
  const first = a.changes(),
    second = b.changes();
  a.receive(second);
  b.receive(first);
  b.receive(first);
  c.receive(b.changes());
  for (const peer of [a, b, c]) assert.equal(peer.text.toString(), "事前調査🍋");
});
test("本文以外の更新とサイズ超過を拒否する", () => {
  const a = sharedBody("原文"),
    b = new Y.Doc();
  b.getMap("settings").set("flag", 1);
  assert.throws(() => a.receive(Y.encodeStateAsUpdate(b)));
  assert.throws(() => a.receive(new Uint8Array(49153)));
  assert.equal(a.text.toString(), "原文");
});

test("直接接続ではTURNの認証情報を取得せず、STUNの指定を維持する", async () => {
  const config = connectionConfig(() => assert.fail("unexpected TURN request"));
  assert.deepEqual(await config(false), { iceServers: [] });
  assert.deepEqual(await config(false, "stun:example.org"), {
    iceServers: [{ urls: "stun:example.org" }],
  });
});

test("TURNを強制し、同じ参加中の接続で認証情報を再利用する", async () => {
  let calls = 0;
  const iceServers = [{ urls: ["turn:example.org"], username: "user", credential: "temporary" }];
  const config = connectionConfig(async () => {
    calls++;
    return iceServers;
  });
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await config(true, "stun:example.org"), {
      iceTransportPolicy: "relay",
      iceServers,
    });
  assert.equal(calls, 1);
  await assert.rejects(connectionConfig(async () => [])(true));
  await assert.rejects(config(undefined));
});
