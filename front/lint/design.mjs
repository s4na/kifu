import postcss from "postcss";
import { styleRule } from "./styles.mjs";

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
      const key = field.key.name ?? literal(field.key);
      if (typeof key !== "string") continue;
      const message = styleRule(key, String(literal(field.value)));
      if (message) return message;
    }
  }
}

const designSystem = {
  create(context) {
    function check(node) {
      const message = componentRule(node);
      if (message) context.report({ node, message });
    }
    return {
      JSXOpeningElement: check,
      ImportDeclaration: check,
      AssignmentExpression: check,
      CallExpression: check,
    };
  },
};

export default {
  meta: { name: "kifu" },
  rules: { "design-system": designSystem },
};
