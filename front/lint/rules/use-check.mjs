// チェックボックスを HTML や UI SDK で直接組み立てず、Check を使う。
import { componentRule } from "../ast.mjs";

export default componentRule({
  imports: ["Checkbox", "CheckboxIndicator"],
  matches: (name, attr) =>
    (name === "input" && attr("type") === "checkbox") || attr("role") === "checkbox",
  message: "Check を使ってください",
});
