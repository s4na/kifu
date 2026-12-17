# lint ルール

- 1 ルールを `rules/<ルール名>.mjs` に書き、冒頭の日本語コメントで禁止事項、推奨する書き方、例外を簡潔に説明する。
- 共通部品は `design.mjs`、CSS とインラインスタイルは `styles.mjs` に登録し、`../.oxlintrc.json` で有効にする。
- `../tests/design.test.mjs` に正常例と違反例を追加し、lint とテストを実行する。
- ルールを追加・変更・削除するときは、同じ変更で [ルール一覧](rules/README.md) の表も更新する。
