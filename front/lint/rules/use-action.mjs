// ボタン要素、ボタン型の input、button ロールには Action を使う。タグには Tag を使う。
import { componentRule } from "../ast.mjs";

export default componentRule({
  tag: "button",
  matches: (name, attr) =>
    name === "button" ||
    attr("role") === "button" ||
    (name === "input" && ["button", "submit", "reset", "image"].includes(attr("type"))),
  message: "ボタンには Action、タグには Tag を使ってください",
});
