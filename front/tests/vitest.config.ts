import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [solid()],
  test: {
    environment: "node",
    // 他の Oracles は Go WASM を呼び出す。フロントの実装を検査するのは完了ペースのみ。
    include: ["tests/*.test.mjs", "tests/oracles/pace.test.ts"],
    restoreMocks: true,
  },
});
