import assert from "node:assert/strict";
import test, { describe, it } from "node:test";
import { RuleTester } from "oxlint/plugins-dev";
import plugin from "../lint/design.mjs";
import { checkCSS } from "../lint/styles.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
const filename = "screen.tsx";
new RuleTester().run("kifu/design-system", plugin.rules["design-system"], {
  valid: [
    { filename, code: '// <button/>\nconst x = <Action><input type="text"/></Action>' },
    { filename, code: '<Dialog aria-label="例" />' },
  ],
  invalid: [
    "<button/>",
    "<dialog/>",
    'el.style.fontWeight = "700"',
    'el.style.color = "red"',
    '<div role="dialog"/>',
    '<div role="alertdialog"/>',
    'document.createElement("dialog")',
    '<span style={{fontSize:"1rem"}}/>',
    '<span style={{backgroundColor:"red"}}/>',
    '<span style="padding: 8px"/>',
    '<input type={"checkbox"}/>',
    '<div role="tab"/>',
    '<span style={{color:"#abc"}}/>',
    'document.createElement("button")',
    'import {Checkbox as Box} from "@ui-sdk/solid/checkbox"',
  ].map((code) => ({ filename, code, errors: 1 })),
});

test("CSS の直書きと共通変数の上書きを検出する", () => {
  for (const css of [
    "color:#abc",
    "color:red",
    "color:rgb(0 0 0)",
    "--danger:var(--ink)",
    "font-size:14px",
    "gap:8px",
    "border-radius:7px",
    "font-size:120%",
    "padding:clamp(4px, 2vw, 50px)",
  ]) {
    assert.equal(checkCSS("screen.css", ".x{" + css + "}").length, 1, css);
  }
  assert.deepEqual(checkCSS("screen.css", ".x{color:var(--danger);gap:var(--s2);width:8px}"), []);
});
