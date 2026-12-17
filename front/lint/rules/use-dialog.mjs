// dialog 要素や同等のロールを直接使わず、外側のクリックと Esc を扱う Dialog を使う。
import { componentRule } from "../ast.mjs";

export default componentRule({
  tag: "dialog",
  matches: (name, attr) => name === "dialog" || ["dialog", "alertdialog"].includes(attr("role")),
  message: "Dialog を使ってください",
});
