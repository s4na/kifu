import { color } from "d3-color";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import postcss from "postcss";
import { parseSync } from "rolldown/utils";

const source = new URL("../src/", import.meta.url);
const read = (file) => readFileSync(new URL(file, source), "utf8");
const tokens = postcss.parse(read("design/tokens.css"));
const shared = new Set();
const spacing = new Set();
const radii = new Set();
tokens.walkDecls((decl) => {
  if (["--radius", "--panel"].includes(decl.prop)) radii.add(decl.value);
  if (decl.prop.startsWith("--")) shared.add(decl.prop);
  if (/^--s\d+$/.test(decl.prop)) spacing.add(decl.value);
});

function styleRule(prop, value) {
  if (!prop.startsWith("--")) prop = prop.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  if (prop === "border-radius" && value.split(/[\s/]+/).some((part) => radii.has(part)))
    return "角丸には --radius または --panel を使ってください";
  if (shared.has(prop)) return "共通変数の上書きは禁止です";
  if (
    (/^(?:color|background|border(?:-.*)?|fill|stroke|.*-color)$/.test(prop) &&
      value.split(/\s+/).some((part) => part !== "transparent" && color(part))) ||
    /#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/i.test(
      value,
    )
  )
    return "色は tokens.css に定義してください";
  if (
    /^font(?:-size|-weight)?$/.test(prop) &&
    /\b(?:\d+(?:\.\d+)?(?:px|rem|em|pt|%)|[1-9]00|(?<!-)bold)(?![\w-])/i.test(value)
  )
    return "文字サイズと太さには共通変数を使ってください";
  if (
    /^(?:(?:margin|padding)(?:-|$)|(?:row-|column-)?gap$)/.test(prop) &&
    value.split(/[\s(),/]+/).some((part) => spacing.has(part))
  )
    return "余白には対応する --s 系の変数を使ってください";
}

function literal(node) {
  if (node?.type === "JSXExpressionContainer") return literal(node.expression);
  if (node?.type === "Literal") return node.value;
  if (node?.type === "TemplateLiteral" && !node.expressions.length)
    return node.quasis[0].value.cooked;
}

function componentRule(node) {
  if (
    node.type === "AssignmentExpression" &&
    node.left.object?.property?.name === "style" &&
    node.left.property?.name
  ) {
    const value = literal(node.right);
    if (typeof value === "string" || typeof value === "number")
      return styleRule(node.left.property.name, String(value));
  }
  if (
    node.type === "ImportDeclaration" &&
    node.source.value.startsWith("@ui-sdk/solid") &&
    node.specifiers.some((spec) =>
      /^(Checkbox|CheckboxIndicator|TabsTab|TabsList)$/.test(spec.imported?.name),
    )
  )
    return "Check または ViewTabs を使ってください";
  if (node.type === "CallExpression" && node.callee.property?.name === "createElement") {
    const tag = literal(node.arguments[0]);
    if (tag === "button") return "Action を使ってください";
    if (tag === "dialog") return "Dialog を使ってください";
  }
  if (node.type !== "JSXOpeningElement") return;
  const attr = (key) => node.attributes.find((a) => a.name?.name === key)?.value;
  const name = node.name.name;
  const role = literal(attr("role"));
  const type = literal(attr("type"));
  if (name === "dialog" || role === "dialog" || role === "alertdialog")
    return "Dialog を使ってください";
  if (
    name === "button" ||
    role === "button" ||
    (name === "input" && ["button", "submit", "reset", "image"].includes(type))
  )
    return "ボタンには Action、タグには Tag を使ってください";
  if ((name === "input" && type === "checkbox") || role === "checkbox")
    return "Check を使ってください";
  if (role === "tab" || role === "tablist") return "ViewTabs を使ってください";
  const inline = literal(attr("style"));
  if (typeof inline === "string") {
    for (const decl of postcss.parse(inline).nodes) {
      if (decl.type !== "decl") continue;
      const message = styleRule(decl.prop, decl.value);
      if (message) return message;
    }
  }
  const style = attr("style")?.expression;
  if (style?.type === "ObjectExpression") {
    for (const field of style.properties) {
      if (field.type !== "Property") continue;
      const message = styleRule(field.key.name ?? literal(field.key), String(literal(field.value)));
      if (message) return message;
    }
  }
}

function violations(file, text) {
  const errors = [];
  if (file.endsWith(".css")) {
    postcss.parse(text, { from: file }).walkDecls((decl) => {
      const message = styleRule(decl.prop, decl.value);
      if (message) errors.push(file + ":" + decl.source.start.line + " " + message);
    });
  } else {
    const result = parseSync(file, text);
    assert.equal(result.errors.length, 0, file + ": " + result.errors.join("\n"));
    function visit(node) {
      if (!node || typeof node !== "object") return;
      const message = componentRule(node);
      if (message)
        errors.push(file + ":" + text.slice(0, node.start).split("\n").length + " " + message);
      for (const child of Object.values(node)) visit(child);
    }
    visit(result.program);
  }
  return errors;
}

test("画面は共通部品とデザイントークンを使う", () => {
  const errors = [];
  for (const file of readdirSync(source, { recursive: true })) {
    if (file === join("design", "tokens.css") || file === join("design", "ui.tsx")) continue;
    if (/\.(?:css|[jt]sx?)$/.test(file)) errors.push(...violations(file, read(file)));
  }
  assert.deepEqual(errors, []);
});

test("独自実装を検出し、コメントや通常の入力欄は許可する", () => {
  for (const code of [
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
  ]) {
    assert.equal(violations("screen.tsx", code).length, 1, code);
  }
  assert.deepEqual(
    violations("screen.tsx", '// <button/>\nconst x = <Action><input type="text"/></Action>'),
    [],
  );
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
    assert.equal(violations("screen.css", ".x{" + css + "}").length, 1, css);
  }
  assert.deepEqual(violations("screen.css", ".x{color:var(--danger);gap:var(--s2);width:8px}"), []);
});
