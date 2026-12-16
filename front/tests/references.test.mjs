import assert from "node:assert/strict";
import { test } from "node:test";
import { references } from "../src/features/issues/references.ts";

const titles = new Map([
  [7, "本棚"],
  [18, "読了日"],
]);
test("文中のイシュー番号をタイトルに置き換え、未登録の番号は残す", () => {
  assert.deepEqual(references("関連は#7、#18です。#91", titles), [
    "関連は",
    { id: 7, title: "本棚" },
    "、",
    { id: 18, title: "読了日" },
    "です。#91",
  ]);
});
test("URL、コード、識別子の一部と一致した番号は変えない", () => {
  for (const text of [
    "https://example.org/a#7",
    "a#7 #7abc ##7 #07 #71",
    "`#7`",
    "```sh\n#7\n```",
    "\\#7",
    "/page/#18",
  ]) {
    assert.deepEqual(references(text, titles), [text]);
  }
});
