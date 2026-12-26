import { oracleProperty } from "@tanstack/oracles";
import fc from "fast-check";
import { post, withDatabase } from "./api";
import { check, fault, histories } from "./history";

const conditions = fc.record({
  status: fc.constantFrom("open", "done", "todo"),
  tags: fc.subarray(["UI", "Web"]),
  archived: fc.constantFrom("true", "all", "false"),
  word: fc.constantFrom("", "ab", "検索"),
});
const issues = [
  { title: "AB検索", status: "todo", tags: ["UI", "Web"], archived: false },
  { title: "ab一覧", status: "done", tags: ["UI"], archived: false },
  { title: "検索", status: "waiting", tags: ["Web"], archived: false },
  { title: "AB検索2", status: "waiting", tags: ["UI", "Web"], archived: true },
  { title: "ab検索3", status: "todo", tags: ["Web"], archived: false },
] as const;
const bothTags = "両方のタグに一致する行を取得";

oracleProperty({
  id: "combined-filters",
  law: {
    statement: "一覧と編集用の検索結果には、すべての条件に合うイシューだけが1回ずつ含まれる。",
    authority: "docs/usage.md#絞り込み",
    limits: "ステータス、複数タグ、アーカイブ、タイトルの部分一致を組み合わせる。",
  },
  histories: histories(
    fc.array(conditions, { minLength: 1, maxLength: 6 }),
    [
      { status: "done", tags: ["Web"], archived: "true", word: "" },
      { status: "open", tags: ["UI", "Web"], archived: "all", word: "ab" },
    ],
    {
      name: "複数タグとアーカイブを組み合わせる",
      enters: [bothTags],
      build(queries) {
        return queries.with(0, { ...queries[0], status: "open", tags: ["UI", "Web"] });
      },
    },
  ),
  model(queries) {
    return queries.map(({ status, tags, word, archived }) => {
      const matches = issues
        .filter(
          (row) =>
            (status === "open" ? row.status !== "done" : row.status === status) &&
            (archived === "all" || String(row.archived) === archived) &&
            tags.every((tag) => row.tags.some((value) => value === tag)) &&
            row.title.toLowerCase().includes(word),
        )
        .map((row) => row.title)
        .sort();
      return { list: matches, browse: matches };
    });
  },
  reached(queries, _, expected) {
    return queries.some(({ tags }, i) => tags.length === 2 && expected[i].list.length > 0)
      ? [bothTags]
      : [];
  },
  driver(queries, observe) {
    withDatabase(() => {
      for (const { archived, tags, ...row } of issues) {
        const { id } = post("/api/save", { kind: "issue", ...row, tags: [...tags] });
        if (archived) post("/api/archive", { id, archived });
      }
      for (const { status, tags, word, archived } of queries) {
        const query = [
          `status:${status}`,
          ...tags.map((tag) => `tag:${tag}`),
          archived === "false" ? "" : `archived:${archived}`,
          word,
        ]
          .join(" ")
          .trim();
        const list = post("/api/list", { kind: "issue", query });
        const { items } = post("/api/browse", { mode: "list", query });
        observe(query, {
          list: list.map((x) => x.title).sort(),
          browse: items.map((x) => x.title).sort(),
        });
      }
    });
  },
  check,
  calibrations: [
    fault("片方のタグしかない行が混ざる", (row: { browse: string[] }) => ({
      ...row,
      browse: [...row.browse, "ab検索3"],
    })),
  ],
});
