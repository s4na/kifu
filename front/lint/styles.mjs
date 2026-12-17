import postcss from "postcss";
import noTokenOverride from "./rules/no-token-override.mjs";
import useColor from "./rules/use-color.mjs";
import useTypography from "./rules/use-typography.mjs";
import useSpacing from "./rules/use-spacing.mjs";
import useRadius from "./rules/use-radius.mjs";

export const styleRules = {
  "no-token-override": noTokenOverride,
  "use-color": useColor,
  "use-typography": useTypography,
  "use-spacing": useSpacing,
  "use-radius": useRadius,
};

export function checkCSS(file, text) {
  const errors = [];
  postcss.parse(text, { from: file }).walkDecls((decl) => {
    for (const [name, check] of Object.entries(styleRules)) {
      const message = check(decl.prop, decl.value);
      if (message)
        errors.push(file + ":" + decl.source.start.line + " kifu/" + name + " " + message);
    }
  });
  return errors;
}
