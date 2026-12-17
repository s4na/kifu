import assert from "node:assert/strict";
import { test } from "node:test";
import { nextViewTitle } from "../src/features/views/names.ts";

test("標準のリストを含めて表示モードごとに名前を付ける", () => {
  assert.equal(nextViewTitle("list", []), "リスト2");
  assert.equal(nextViewTitle("kanban", []), "かんばん");
  assert.equal(nextViewTitle("schedule", []), "リリーススケジュール");
  assert.equal(nextViewTitle("gantt", []), "ガントチャート");
});

test("同じ名前があるときだけ空いている最初の番号を使う", () => {
  const titles = ["かんばん", "かんばん3", "リスト2", "作業用かんばん"];
  assert.equal(nextViewTitle("kanban", titles), "かんばん2");
  assert.equal(nextViewTitle("kanban", [...titles, "かんばん2"]), "かんばん4");
  assert.equal(nextViewTitle("list", titles), "リスト3");
});
