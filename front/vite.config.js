import solid from "@solidjs/vite-plugin";
export default {
  plugins: [solid()],
  build: {
    rolldownOptions: { input: { app: "index.html", design: "design.html" } },
    outDir: "../backend/dist",
    emptyOutDir: true,
  },
};
