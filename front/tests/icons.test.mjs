import assert from "node:assert/strict";
import { test } from "node:test";
import nodes from "lucide-static/icon-nodes.json" with { type: "json" };
import catalog from "../../backend/internal/icons/dist/catalog.json" with { type: "json" };
import { iconParts, iconQuery, searchIcons } from "../src/design/iconSearch.ts";

test("Web と MCP の候補に対応する SVG があり、名前の完全一致を優先する", () => {
  assert.deepEqual(new Set(catalog.map(([name]) => name)), new Set(Object.keys(nodes)));
  assert.equal(searchIcons("BUG")[0], "bug");
  assert.equal(searchIcons("調査")[0], "search");
  assert.ok(searchIcons("defect").includes("bug"));
});
test("カーソル直前だけを補完し、時刻、URL、メンション、確定済みの名前では開かない", () => {
  assert.deepEqual(iconQuery("文中:bu 後半", 5), { start: 2, end: 5, term: "bu" });
  for (const text of [
    "12:30",
    "https:",
    "https://example.org/:bug",
    "@user:",
    "完了:bug:",
    "完了:bug:済",
  ]) {
    assert.equal(iconQuery(text, text.length), null, text);
  }
});
test("複数のアイコンを表示し、未登録名、URL、コードは残す", () => {
  const rest = " :unknown-name: https://example.org/:bug: `:bug:`";
  assert.deepEqual(
    iconParts(":bug:と:rocket:" + rest, (name) => name),
    ["bug", "と", "rocket", rest],
  );
});

test("各カテゴリの見出しと選択肢に対応するアイコンがある", async () => {
  const { groups } = await import("../src/design/iconGroups.ts");
  for (const group of groups) {
    const names = group.names.split(" ").filter(Boolean);
    assert.equal(new Set(names).size, names.length);
    for (const name of [group.icon, ...names]) assert.ok(nodes[name], name);
  }
});
