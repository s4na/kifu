import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseSync } from "rolldown/utils";
import { assertStable } from "./navigation-positions.mjs";

// 画面幅ごとに、再現に必要な操作を順番に指定する。
const required = [
  [375, "openMenu", "openList"],
  [452, "openMenu", "openList"],
  [1280, "openList"],
];
const file = "navigation.layout.mjs";
const source = readFileSync(new URL(file, import.meta.url), "utf8");

function calls(node, matches) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "CallExpression" && matches(node.callee)) return true;
  return Object.values(node).some((child) => calls(child, matches));
}

function missingCases(code) {
  const { program, errors } = parseSync(file, code);
  assert.equal(errors.length, 0, errors.join("\n"));
  const functions = new Map(
    program.body
      .filter((node) => node.type === "FunctionDeclaration")
      .map((node) => [node.id.name, node.body]),
  );
  const runner = functions.get("navigation");
  if (
    !calls(runner, (fn) => fn.name === "assertStable") ||
    !calls(runner, (fn) => fn.name === "step")
  )
    return required;
  const cases = [];
  for (const statement of program.body) {
    const call = statement.expression;
    // トップレベルの test(名前, navigation(幅, ...操作)) だけを対象にする。
    if (
      call?.type !== "CallExpression" ||
      call.callee.name !== "test" ||
      call.arguments.length !== 2
    )
      continue;
    const run = call.arguments[1];
    if (run.type !== "CallExpression" || run.callee.name !== "navigation") continue;
    const [width, ...steps] = run.arguments;
    if (
      steps.every((step) => calls(functions.get(step.name), (fn) => fn.property?.name === "click"))
    ) {
      cases.push([width?.value, ...steps.map((step) => step.name)]);
    }
  }
  return required.filter(
    (expected) => !cases.some((actual) => expected.every((value, i) => value === actual[i])),
  );
}

test("メニュー表示と一覧への移動を検査するブラウザテストが登録されている", () => {
  const missing = missingCases(source);
  assert.deepEqual(
    missing,
    [],
    file + " に不足しているテスト: " + missing.map((row) => row.join(" → ")).join(", "),
  );
});

test("コメント、スキップ、操作や検証の抜けを検出する", () => {
  const setup = `
    function openMenu() { menu.click(); }
    function openList() { link.click(); }
    function navigation() { step(); assertStable(frames); }
  `;
  assert.deepEqual(
    missingCases(
      setup +
        `
      // test("スマホ", navigation(375, openMenu, openList));
      test.skip("狭い画面", navigation(452, openMenu, openList));
      test("PC", navigation(1280));
    `,
    ),
    required,
  );
  const pc = setup + 'test("PC", navigation(1280, openList));';
  assert.deepEqual(missingCases(pc), required.slice(0, 2));
  assert.deepEqual(missingCases(pc.replace("assertStable(frames);", "")), required);
  assert.deepEqual(missingCases(pc.replace("link.click();", "")), required);
});

test("本文・見出し・追加ボタンが一瞬だけ動いて戻る場合も検出する", () => {
  const start = [
    [0, 66],
    [16, 83],
    [288, 82],
  ];
  assert.doesNotThrow(() => assertStable([start, start], "静止"));
  for (const index of start.keys()) {
    for (const axis of [0, 1]) {
      const moved = structuredClone(start);
      moved[index][axis] += 2;
      assert.throws(() => assertStable([start, moved, start], "一時的な移動"), /座標/);
    }
  }
});
