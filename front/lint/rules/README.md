# デザインシステムの lint ルール

ルール名から実装を開けます。共通部品は [ui.tsx](../../src/design/ui.tsx)、共通変数は [tokens.css](../../src/design/tokens.css) に定義しています。

| ルール                                            | 検出する書き方の例                                                            | 推奨する書き方                                                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [`kifu/use-action`](use-action.mjs)               | `<button>`、`<input type="submit">`、`role="button"`                          | ボタンには `Action`、タグには `Tag` を使う                           |
| [`kifu/use-check`](use-check.mjs)                 | `<input type="checkbox">`、`role="checkbox"`、UI SDK の `Checkbox` の直接利用 | `Check` を使う                                                       |
| [`kifu/use-dialog`](use-dialog.mjs)               | `<dialog>`、`role="dialog"`、`role="alertdialog"`                             | 外側のクリックと Esc に対応した `Dialog` を使う                      |
| [`kifu/use-view-tabs`](use-view-tabs.mjs)         | `role="tab"`、`role="tablist"`、UI SDK の `TabsList` の直接利用               | `ViewTabs` を使う                                                    |
| [`kifu/use-color`](use-color.mjs)                 | `color: red`、`background: #fff` などの色の直書き                             | `color: var(--ink)` などの共通変数を使う。`transparent` は指定できる |
| [`kifu/use-typography`](use-typography.mjs)       | `font-size: 14px`、`font-weight: 600`                                         | `font-size: var(--body)`、`font-weight: var(--weight-emphasis)`      |
| [`kifu/use-spacing`](use-spacing.mjs)             | `margin: 4px`、`padding: 12px`、`gap: 8px`                                    | `gap: var(--s2)` などの余白変数を使う                                |
| [`kifu/use-radius`](use-radius.mjs)               | `border-radius: 7px` などの定義済みの角丸の直書き                             | `var(--radius)` または `var(--panel)` を使う                         |
| [`kifu/no-token-override`](no-token-override.mjs) | 画面側での `--ink` などの共通変数の上書き                                     | 共通変数を参照する。画面独自の変数には別の名前を付ける               |
