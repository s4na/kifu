// tab と tablist のロールや UI SDK のタブ一覧を直接使わず、ViewTabs を使う。
import { componentRule } from "../ast.mjs";

export default componentRule({
  imports: ["TabsTab", "TabsList"],
  matches: (_, attr) => ["tab", "tablist"].includes(attr("role")),
  message: "ViewTabs を使ってください",
});
