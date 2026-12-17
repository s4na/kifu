// 定義済みの余白を margin、padding、gap に指定するときは --s 系の変数を使う。
import { tokens } from "../tokens.mjs";

const spacing = new Set(
  [...tokens].filter(([key]) => /^--s\d+$/.test(key)).map(([, value]) => value),
);

export default function check(prop, value) {
  if (
    /^(?:(?:margin|padding)(?:-|$)|(?:row-|column-)?gap$)/.test(prop) &&
    value.split(/[\s(),/]+/).some((part) => spacing.has(part))
  )
    return "余白には対応する --s 系の変数を使ってください";
}
