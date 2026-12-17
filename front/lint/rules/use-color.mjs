// 色名、カラーコード、色関数を直接書かず、共通変数を使う。transparent は許可する。
import { color } from "d3-color";

export default function check(prop, value) {
  if (
    (/^(?:color|background|border(?:-.*)?|fill|stroke|.*-color)$/.test(prop) &&
      value.split(/\s+/).some((part) => part !== "transparent" && color(part))) ||
    /#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/i.test(
      value,
    )
  )
    return "色は tokens.css に定義してください";
}
