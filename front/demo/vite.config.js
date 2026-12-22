import solid from "@solidjs/vite-plugin";

export default {
  build: { rolldownOptions: { input: ["demo/index.html", "demo/design.html"] } },
  base: "./",
  publicDir: "../public",
  plugins: [solid()],
  worker: { format: "es" },
};
