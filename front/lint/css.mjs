import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { checkCSS } from "./styles.mjs";

const source = new URL("../src/", import.meta.url);
for (const file of readdirSync(source, { recursive: true })) {
  if (!file.endsWith(".css") || file === join("design", "tokens.css")) continue;
  for (const error of checkCSS(file, readFileSync(new URL(file, source), "utf8"))) {
    console.error("src/" + error);
    process.exitCode = 1;
  }
}
