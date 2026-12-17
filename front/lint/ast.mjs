export function literal(node) {
  if (node?.type === "JSXExpressionContainer") return literal(node.expression);
  if (node?.type === "Literal") return node.value;
  if (node?.type === "TemplateLiteral" && !node.expressions.length)
    return node.quasis[0].value.cooked;
}

export function componentRule({ matches, tag, imports, message }) {
  return {
    create(context) {
      return {
        JSXOpeningElement(node) {
          const attr = (key) => literal(node.attributes.find((a) => a.name?.name === key)?.value);
          if (matches(node.name.name, attr)) context.report({ node, message });
        },
        CallExpression(node) {
          if (
            tag &&
            node.callee.property?.name === "createElement" &&
            literal(node.arguments[0]) === tag
          )
            context.report({ node, message });
        },
        ImportDeclaration(node) {
          if (
            imports &&
            node.source.value.startsWith("@ui-sdk/solid") &&
            node.specifiers.some((spec) => imports.includes(spec.imported?.name))
          )
            context.report({ node, message });
        },
      };
    },
  };
}
