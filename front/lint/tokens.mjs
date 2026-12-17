import { readFileSync } from "node:fs";
import postcss from "postcss";

const file = new URL("../src/design/tokens.css", import.meta.url);
export const tokens = new Map();
postcss.parse(readFileSync(file, "utf8")).walkDecls((decl) => {
  if (decl.prop.startsWith("--")) tokens.set(decl.prop, decl.value);
});
