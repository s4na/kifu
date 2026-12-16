import assert from "node:assert/strict";
import { test } from "node:test";
import { recurrenceLabel, changeRule } from "../src/features/calendar/rule.ts";

test("繰り返しを一覧で読める形にする", () => {
  assert.equal(recurrenceLabel("weekly;days=531;interval=2"), "2週ごと 月・水・金");
  assert.equal(recurrenceLabel("monthly;business=-1"), "毎月 最終営業日");
  assert.equal(recurrenceLabel("monthly;nth=L:5"), "毎月 最終金曜日");
  assert.equal(
    recurrenceLabel("yearly;month=4;day=1;adjust=next"),
    "毎年 4月1日 翌営業日に繰り越し",
  );
});
test("月末から指定日に切り替えても休日設定を保つ", () => {
  const raw = changeRule("monthly;last=1;adjust=previous;calendar=3", { last: "", day: "25" });
  assert.equal(raw, "monthly;adjust=previous;calendar=3;day=25");
});
