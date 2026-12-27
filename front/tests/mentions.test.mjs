import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mentionTargets,
  mentionParts,
  mentionQuery,
  readDraft,
  withRecipients,
} from "../src/features/comments/mentions.ts";

const users = [
  { id: "google:1", nickname: "Ｘ　ＸＸ", email: "green@example.invalid" },
  { id: "google:2", nickname: "Ｘ　ＸＸ", email: "other@example.invalid" },
];
const targets = mentionTargets({
  users,
  teams: [{ id: "dev", name: "開発" }],
  groups: [{ id: "launch", name: "公開準備" }],
});

test("同じニックネームの別人を区別し、改名後も同じ ID に宛てたコメントを表示する", () => {
  const tokens = ["@{user:google:2}", "@{team:dev}", "@{group:launch}"];
  const body = "確認をお願いします。\n#42";
  const text = withRecipients(tokens, body);
  assert.deepEqual(readDraft(text, targets), { tokens, body });
  const updated = mentionTargets({ users: [users[0], { ...users[1], nickname: "ＸＸＸ　ＸＸ" }] });
  assert.equal(mentionParts(text, updated)[0].name, "ＸＸＸ　ＸＸ");
  assert.deepEqual(
    mentionParts(text, targets).map((p) => (typeof p === "string" ? p : p.name)),
    ["Ｘ　ＸＸ", " ", "開発", " ", "公開準備", "\n" + body],
  );
});

test("通常のメールアドレス、メンションの直後、未知の ID を候補や別人に置き換えない", () => {
  assert.equal(mentionQuery("user@example.invalid", 10), null);
  assert.equal(mentionQuery("@{user:google:1}", 16), null);
  assert.deepEqual(mentionQuery("確認 @X です", 5), { term: "x", start: 3, end: 5 });
  assert.deepEqual(mentionQuery("確認　@ＸＸ です", 6), { term: "xx", start: 3, end: 6 });
  const body = "@{user:deleted}\n通常の本文";
  assert.deepEqual(readDraft(body, targets), { tokens: [], body });
  assert.equal(mentionParts(body, targets).join(""), body);
  assert.equal(withRecipients([], body), body);
});
