import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// oracle-replay はこのファイルのディレクトリで起動する。常に front から
// テストを探し、Solid のブラウザ用設定を通さず Node 版の sql.js を使う。
export default defineConfig({
  root: fileURLToPath(new URL("../../", import.meta.url)),
  test: { include: ["tests/oracles/*.test.ts"] },
});
