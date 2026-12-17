// 定義済みの角丸を直接指定せず、--radius または --panel を使う。
import { tokens } from "../tokens.mjs";

const radii = new Set([tokens.get("--radius"), tokens.get("--panel")]);

export default function check(prop, value) {
  if (prop === "border-radius" && value.split(/[\s/]+/).some((part) => radii.has(part)))
    return "角丸には --radius または --panel を使ってください";
}
