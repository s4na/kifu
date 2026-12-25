// Build the shared Web and MCP catalog from the installed Lucide package.
import tags from "lucide-static/tags.json" with { type: "json" };
import { mkdirSync, writeFileSync } from "node:fs";

const common = {
  bug: "バグ 不具合 障害 修正",
  "square-plus": "追加 新規 機能 開発",
  search: "検索 調査 確認",
  wrench: "修正 保守 メンテナンス",
  rocket: "リリース 公開 デプロイ",
  "file-text": "資料 文書 ドキュメント",
  "sliders-horizontal": "改善 調整 設定",
  "message-circle": "相談 コメント 連絡",
  "git-pull-request": "レビュー プルリクエスト",
  coffee: "休憩 雑談 コーヒー",
  "circle-check": "完了 確認 承認",
  "triangle-exclamation-point": "警告 注意 緊急",
  calendar: "予定 日程 カレンダー",
  clock: "時間 期限",
  lightbulb: "提案 アイデア",
  users: "会議 チーム 打ち合わせ",
  "flask-conical": "検証 実験 テスト",
  paintbrush: "デザイン",
  lock: "セキュリティ 鍵",
  star: "重要 星",
};
const names = [...new Set([...Object.keys(common), ...Object.keys(tags)])];
const rows = names.map((name) =>
  JSON.stringify([name, [...tags[name], common[name] ?? ""].join(" ").trim().toLowerCase()]),
);
const output = new URL("../backend/internal/icons/dist/", import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL("catalog.json", output), "[" + rows.join(",\n") + "]\n");
