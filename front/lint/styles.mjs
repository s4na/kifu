import { color } from "d3-color";
import { readFileSync } from "node:fs";
import postcss from "postcss";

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

export function styleRule(prop, value) {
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

export function checkCSS(file, text) {
  const errors = [];
  postcss.parse(text, { from: file }).walkDecls((decl) => {
    const message = styleRule(decl.prop, decl.value);
    if (message) errors.push(file + ":" + decl.source.start.line + " " + message);
  });
  return errors;
}
