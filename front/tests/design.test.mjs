import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { describe, it } from "node:test";
import { RuleTester } from "oxlint/plugins-dev";
import plugin from "../lint/design.mjs";
import { checkCSS } from "../lint/styles.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester();
const filename = "screen.tsx";
const cases = {
  "use-action": {
    valid: ['// <button/>\nconst x = <Action><input type="text"/></Action>', "<Tag/>"],
    invalid: [
      "<button/>",
      '<input type="submit"/>',
      '<div role="button"/>',
      'document.createElement("button")',
    ],
  },
  "use-dialog": {
    valid: ['<Dialog aria-label="例" />', 'document.createElement("div")'],
    invalid: [
      "<dialog/>",
      '<div role="dialog"/>',
      '<div role="alertdialog"/>',
      'document.createElement("dialog")',
    ],
  },
  "use-check": {
    valid: ["<Check/>", '<input type="text"/>'],
    invalid: [
      '<input type={"checkbox"}/>',
      '<span role="checkbox"/>',
      'import {Checkbox as Box} from "@ui-sdk/solid/checkbox"',
    ],
  },
  "use-view-tabs": {
    valid: ["<ViewTabs/>", 'import {TabsPanel} from "@ui-sdk/solid/tabs"'],
    invalid: [
      '<div role="tab"/>',
      '<div role="tablist"/>',
      'import {TabsList} from "@ui-sdk/solid/tabs"',
    ],
  },
  "no-token-override": {
    valid: ['<span style={{"--local":"1"}}/>'],
    invalid: ['<span style={{"--danger":"var(--ink)"}}/>'],
  },
  "use-color": {
    valid: ['<span style={{color:"var(--ink)"}}/>', 'el.style.color = "transparent"'],
    invalid: [
      'el.style.color = "red"',
      '<span style={{backgroundColor:"red"}}/>',
      '<span style={{color:"#abc"}}/>',
    ],
  },
  "use-typography": {
    valid: ['el.style.fontWeight = "var(--weight-bold)"'],
    invalid: ['el.style.fontWeight = "700"', '<span style={{fontSize:"1rem"}}/>'],
  },
  "use-spacing": {
    valid: ['<span style="padding: var(--s2)"/>'],
    invalid: ['<span style="padding: 8px"/>'],
  },
  "use-radius": {
    valid: ['<span style={{borderRadius:"var(--panel)"}}/>'],
    invalid: ['<span style={{borderRadius:"12px"}}/>'],
  },
};

const config = JSON.parse(readFileSync(new URL("../.oxlintrc.json", import.meta.url)));
for (const [name, rule] of Object.entries(plugin.rules)) {
  const id = "kifu/" + name;
  assert.equal(config.overrides[0].rules[id], "error", id);
  const { valid, invalid } = cases[name];
  tester.run(id, rule, {
    valid: valid.map((code) => ({ filename, code })),
    invalid: invalid.map((code) => ({ filename, code, errors: 1 })),
  });
}

for (const [name, valid, invalid] of [
  ["use-color", "color:var(--danger)", ["color:#abc", "color:red", "color:rgb(0 0 0)"]],
  ["no-token-override", "--local:var(--ink)", ["--danger:var(--ink)"]],
  [
    "use-typography",
    "font-size:var(--body)",
    ["font-size:14px", "font-size:120%", "font-weight:700"],
  ],
  ["use-spacing", "gap:var(--s2);width:8px", ["gap:8px", "padding:clamp(4px, 2vw, 50px)"]],
  ["use-radius", "border-radius:var(--radius)", ["border-radius:7px"]],
]) {
  test("CSS kifu/" + name, () => {
    assert.deepEqual(checkCSS("screen.css", ".x{" + valid + "}"), []);
    for (const css of invalid) {
      const errors = checkCSS("screen.css", ".x{" + css + "}");
      assert.equal(errors.length, 1, css);
      assert.ok(errors[0].includes("kifu/" + name + " "), css);
    }
  });
}
