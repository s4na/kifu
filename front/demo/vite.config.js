import { readFileSync } from "node:fs";
import solid from "@solidjs/vite-plugin";
import { load, JSON_SCHEMA } from "js-yaml";

const seed = new URL("../../backend/internal/app/demo.yaml", import.meta.url);
const { items, comments, reviews } = load(readFileSync(seed, "utf8"), { schema: JSON_SCHEMA });

export default {
  base: "./",
  plugins: [solid()],
  define: {
    DEMO: JSON.stringify({
      issues: items.filter((item) => item.kind === "issue" && !item.archived),
      comments,
      questions: reviews
        .filter((r) => !r.answer)
        .map(({ issue_id, question }) => ({ issue_id, question })),
    }),
  },
};
