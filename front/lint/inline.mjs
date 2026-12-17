import postcss from "postcss";
import { literal } from "./ast.mjs";

function declarations(node) {
  const result = [];
  const inline = literal(node.value);
  if (typeof inline === "string") {
    postcss.parse(inline).walkDecls(({ prop, value }) => result.push([prop, value]));
  } else if (node.value?.expression?.type === "ObjectExpression") {
    for (const field of node.value.expression.properties) {
      if (field.type !== "Property") continue;
      const key = field.key.name ?? literal(field.key);
      if (typeof key === "string") result.push([key, literal(field.value)]);
    }
  }
  return result;
}

// 同じ style 属性はルール間で解析結果を共有する。
const cache = new WeakMap();

export function inlineRule(check) {
  return {
    create(context) {
      function report(node, prop, value) {
        if (!prop.startsWith("--")) prop = prop.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
        const message = check(prop, String(value));
        if (message) context.report({ node, message });
      }
      return {
        JSXAttribute(node) {
          if (node.name.name !== "style") return;
          if (!cache.has(node)) cache.set(node, declarations(node));
          for (const [prop, value] of cache.get(node)) report(node, prop, value);
        },
        AssignmentExpression(node) {
          if (node.left.object?.property?.name === "style" && node.left.property?.name)
            report(node, node.left.property.name, literal(node.right));
        },
      };
    },
  };
}
