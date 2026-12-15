# 棋譜 / Kifu

Macで使うローカルのタスク管理アプリ。Solid 2と[UI SDK](https://ui-sdk.dev/)で作った画面とMCPサーバーが、Goの同じ処理を通じてSQLiteを読み書きします。どちらもDockerで動きます。

![ページ内タブで「今週のボード」を選択したかんばん](docs/screenshots/kanban.png)

<details>
<summary>リストとスケジュールの画面を見る</summary>

### リスト

![イシューとサブイシューの階層を表示したリスト](docs/screenshots/list.png)

### スケジュール

![期限ごとにイシューをまとめたスケジュール](docs/screenshots/schedule.png)

</details>

## 起動

Docker Desktopなど、MacのホームディレクトリをマウントできるローカルのDocker環境を起動してください。

```sh
brew tap s4na/kifu https://github.com/s4na/kifu.git
brew install s4na/kifu/kifu
kifu
```

[本番の画面](http://127.0.0.1:7410)を開きます。初回はDockerイメージのビルドにネット接続と時間が必要です。先に `kifu build` で準備できます。サーバーは Ctrl+C で停止します。

リポジトリからは `bin/kifu` で[開発用の画面](http://127.0.0.1:7411)を起動します。ソース変更後は再起動してください。ビルド時にGoのテストも実行します。

## バージョン

`kifu --version`（リポジトリでは `bin/kifu --version`）で確認できます。
バージョンは `MAJOR.MINOR.PATCH` 形式で、互換性を壊す変更、機能追加、修正の順に各桁を使います。Gitタグは `v0.2.0` の形式です。

## 環境の切り替え

| モード | ポート | データベース |
| --- | --- | --- |
| production（Homebrewの既定） | 7410 | `~/.kifu/production/kifu.sqlite3` |
| development（リポジトリの既定） | 7411 | `~/.kifu/development/kifu.sqlite3` |
| test | 7412 | `~/.kifu/test/kifu.sqlite3` |

`--mode`、環境変数 `KIFU_ENV`、起動方法の既定値の順に優先します。
`bin/kifu --mode production` と `kifu` は同じデータを開きます。同じモードのWebサーバーは一つだけ起動してください。MCPは同時に使えます。
testのデータも終了後に残ります。

設定ファイル `~/kifu.yaml` は任意です。起動時の絞り込みを環境別に設定できます。

```yaml
production:
  default_query: ""
development:
  default_query: "status:todo"
test:
  default_query: ""
```

## 使い方

- サイドバーの「＋」でイニシアチブとプロジェクトを作成します。親は任意です。
- プロジェクトを選び「＋ イシュー」で追加します。行の「＋」でサブイシューを作成できます。
- イシューの編集画面でタグを空白かカンマで区切って入力できます。タグをクリックすると同じタグのイシューを一覧できます。
- イシューの詳細には作成日時と完了日時を端末の現地時間で表示します。WebとMCPでは `created_at`、`completed_at` をUTCで自動記録します。完了を取り消すと完了日時が消え、再度完了すると新しい時刻になります。アーカイブやタイトルの変更では日時を維持します。旧版で記録されなかった日時は「不明」です。
- タイトルをクリックすると、編集・アーカイブ・復元ができます。アーカイブは対象の `archived_at` だけを変更し、ステータスと子要素を保持します。
- リスト、かんばん、スケジュール（期限日順）から表示方法を選び、絞り込んで「ビューを保存」を押します。保存したビューはページ上部のタブに並びます。タブをクリックするか左右キーで切り替えると、保存済みの表示方法とクエリが適用されます。選択中のタブは「ビューを編集」から変更・アーカイブできます。
- クエリは空白区切りのAND検索です。例として `under:12 status:waiting 見積` は、ID 12の配下でタイトルに「見積」を含む「まってる」イシューを表示します。

| 条件 | 指定方法 |
| --- | --- |
| ステータス | `status:backlog`（いつかやる）、`status:todo`（やる）、`status:in_progress`（やってる）、`status:waiting`（まってる）、`status:done`（完了） |
| タグ | `tag:UI tag:デザイン` で両方のタグを持つイシュー |
| 期限 | `due:2026-12-15` |
| 親以下の全階層 | `under:12` |
| アーカイブ | 既定は非表示、`archived:true` で保管分のみ、`archived:all` で両方 |

## MCP

stdio対応クライアントの設定例です。Webサーバーの起動は不要です。クライアントからDockerとkifuを実行できるようにしてください。

```json
{
  "mcpServers": {
    "kifu": {
      "command": "kifu",
      "args": ["--mode", "production", "mcp"]
    }
  }
}
```

- `list_items` は `kind`、`id`、`query` で検索します。種類は `initiative`、`project`、`issue`、`view` です。
- `save_item` は新規作成または全項目の置き換えです。作成例は `{"kind":"issue","title":"見積を確認","status":"todo","tags":["見積","確認"]}` です。更新時は最新の項目を読み、IDと維持したい値も含めて送信してください。
- `archive_item` は `{"id":1,"archived":true}` でアーカイブし、`false` で復元します。

MCPクライアントには選択した環境のデータを読み書きする権限があります。試すときは `test` を指定してください。

### Skills over MCP

[Skills拡張](https://github.com/modelcontextprotocol/ext-skills/blob/main/specification/beta/skills.mdx)に対応したクライアントは、`skills/list` と `skills/get` で棋譜のスキルを検出し、`resources/read` で `skill://kifu/SKILL.md` を取得できます。[操作手順](backend/skills/kifu/SKILL.md)はサーバーに同梱しています。拡張に対応していないクライアントでも上記のツールを使えます。

## 開発時のチェック

- `front/` にSolidの画面とnpmの設定があります。ビルド先は `backend/dist/` です。
- `backend/` にGoのHTTP・MCPサーバー、SQLiteの処理、スキルがあります。
- `bindings/` にRustの型生成プログラムがあります。

APIの型を変更したら、Goの構造体と `bindings/src/main.rs` のRust定義を合わせて更新し、`front/` で `npm run bindings` を実行して `front/src/bindings.ts` を再生成してコミットしてください。Rustとts-rsは型生成時にのみ必要です。

GitHub Actionsはmainへのpush、バージョンタグのpush、プルリクエストで以下を確認します。

- フロントエンドは `front/` で `npm ci` 後に `npm run lint`（Oxlint）、`npm run fmt:check`（Oxfmt）、型の再生成差分、`npm run typecheck`、`npm run build` を確認します。整形には `npm run fmt` を使います。
- Rustは `bindings/` で `cargo fmt --check` と `cargo clippy --locked -- -D warnings` を実行します。
- Goは画面のビルド後に `backend/` で `gofmt -l *.go` の出力が空であること、`go vet ./...` と `go test ./...` の成功を確認します。

## リリース

main への push（PRのマージを含む）で CI が成功すると、GitHub Actions がパッチ番号を上げ、Homebrew Formula と Git タグをまとめて更新します。連続した push では最新の main を対象とします。

機能追加などで `VERSION` を公開済みの番号より大きくしておくと、その番号をそのまま使います。手動で番号を上げるときは Actions の CI から Run workflow で main と `minor` などを選びます。自動更新の push には `GITHUB_TOKEN` を使うため、そのコミットやタグから新たな CI は起動しません。
