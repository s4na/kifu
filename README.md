# 棋譜 / Kifu

Macで使うローカルのタスク管理アプリ。Solid 2と[UI SDK](https://ui-sdk.dev/)で作った画面とMCPサーバーが、Goの同じ処理を通じてSQLiteを読み書きします。どちらもDockerで動きます。

![列でステータスを示し、カードでTodoの進捗を確認できるかんばん](docs/screenshots/kanban.png)

<details>
<summary>イシューの詳細・音声入力・リスト・スケジュール・デザイン見本を見る</summary>

### イシューの詳細

![左に本文とTodo、右にスレッド形式のコメントを表示した画面](docs/screenshots/issue.png)

### 音声入力

![文字起こしの確認と修正](docs/screenshots/voice.png)

### リスト

![イシューとサブイシューの階層を表示したリスト](docs/screenshots/list.png)

### スケジュール

![期限ごとにイシューをまとめたスケジュール](docs/screenshots/schedule.png)

### デザインシステム

![棋譜の色・文字・余白・共通部品](docs/screenshots/design.png)

</details>

## スレッド形式のコメント

保存済みのイニシアチブ・プロジェクトはサイドバーの「…」、イシューはタイトルから詳細を開きます。右側（狭い画面では下部）にコメントが並びます。

- 「投稿」または ⌘ + Enter で新しいスレッドを作ります。Enter は改行です。マイクからも入力できます。
- 「返信」を押すと返信先が表示されます。「返信を投稿」で元のコメントの下に時系列で追加します。「×」で返信先だけを解除できます。
- 投稿したコメントはその場で保存されます。詳細画面の「取消」は投稿を取り消しません。アーカイブ後も履歴は残ります。MCP などからの投稿を読むには「更新」を押します。

## 音声入力

タイトル、本文、各 Todo、コメントのマイクを押して話します。約1.6秒の無音、停止ボタン、または60秒で録音を終え、音声を Codex に送信します。結果はその場で修正できます。

- Enter または「反映」でカーソル位置に挿入します。文字を選択していた場合は置換します。入力欄への反映後に、項目は「保存」、コメントは「投稿」または「返信を投稿」で確定します。
- Esc または「キャンセル」で元の入力を保持します。録音中のキャンセルでは送信しません。送信済みの音声は取り消せません。
- Mac の Command Line Tools、ブラウザのマイク許可、ChatGPT でログインした音声対応の Codex が必要です。ChatGPT.app、Codex.app、PATH 上のネイティブ版 Codex の順で探します。ファイル認証（既定は `~/.codex/auth.json`）に対応しています。

文字起こしには [Codex App Server](https://developers.openai.com/codex/app-server) の音声入力対応モデルを使い、ChatGPT プランの利用枠を消費します。API キーへ切り替えません。音声は端末外に送信されます。棋譜の DB には録音を保存せず、音声を通すコンテナのログ保存も無効化します。

Mac の `bin/voice.py` が録音ごとに一時セッションを作ります。Docker には認証ファイルを渡しません。ブラウザから任意の RPC を指定することはできません。ユーザーの MCP 設定やプロジェクトを読み込まず、ツール要求は拒否し、macOS のサンドボックスで子プロセスの起動と一時領域外への書き込みを制限します。サンドボックスを起動できない場合は音声入力を中止します。

## デザインシステム

起動中の棋譜の `/design`（[本番](http://127.0.0.1:7410/design)・[開発](http://127.0.0.1:7411/design)・[デモ](http://127.0.0.1:7413/design)）で、アプリと同じ部品を操作できます。

- [色・文字・余白](front/src/design/tokens.css) は白黒を基本に、進行中・待機・完了とフォーカス、エラーに色を使います。本文14px、補足12px、見出し21px、余白の基本単位は4pxです。
- [部品](front/src/design/ui.tsx)と[スタイル](front/src/design/components.module.css)は画面間で共有します。スタイルは CSS Modules を使い、共通変数と[基本スタイル](front/src/design/base.css)だけを全体に適用します。アイコンと見た目は棋譜で定義し、タブなどの操作に UI SDK を使います。かんばんのステータスは列見出しに表示します。

## 起動

Docker Desktopなど、MacのホームディレクトリをマウントできるローカルのDocker環境を起動してください。

```sh
brew tap s4na/kifu https://github.com/s4na/kifu.git
brew install s4na/kifu/kifu
kifu --web
```

`--web` でサーバーを起動し、応答を確認すると[本番の画面](http://127.0.0.1:7410)をChromeで開きます。Chromeが使えない場合は既定のブラウザで開きます。すでに同じモードで起動していればページだけを開きます。`kifu` のみならサーバーだけを起動します。

```sh
kifu --mode demo --web
kifu --mode test --web
kifu --mode dev --web
kifu --mode prd --web
```

初回はDockerイメージのビルドにネット接続と時間が必要です。先に `kifu build` で準備できます。サーバーは Ctrl+C で停止します。

リポジトリからは `bin/kifu --web` で[開発用の画面](http://127.0.0.1:7411)を起動します。ビルド時にGoのテストも実行します。

### 自動リロード

Mac の Command Line Tools がある場合、Webサーバーの起動中に変更を監視します。

- 開発・デモでは `front/` の JS・TS・CSS・HTML、`backend/` の Go・SQL・デモデータ、Dockerfile、VERSION などの変更を検知します。生成物の `dist/` と `node_modules/` は対象外です。
- 本番ではバージョン変更を監視します。Homebrew 版は `brew upgrade s4na/kifu/kifu` で切り替わったインストール先を読み込みます。自動でダウンロードはしません。
- test、MCP、単発の `build` では監視しません。

ビルド中や失敗時は旧版を維持します。成功後は編集・録音中のタブが閉じるか、編集画面を閉じて数秒経つと、同じポートでコンテナを切り替えます。ブラウザはページ全体を再読み込みし、選択中のビュー、表示モード、絞り込みを復元します。切り替え中は一時的に接続が途切れます。デモでは自動再起動の際もデータが初期化されます。

## バージョン

`kifu --version`（リポジトリでは `bin/kifu --version`）で確認できます。
バージョンは `MAJOR.MINOR.PATCH` 形式で、互換性を壊す変更、機能追加、修正の順に各桁を使います。Gitタグは `v0.2.0` の形式です。

## 環境の切り替え

| モード | ポート | データベース |
| --- | --- | --- |
| production / prd（Homebrewの既定） | 7410 | `~/.kifu/production/kifu.sqlite3` |
| development / dev（リポジトリの既定） | 7411 | `~/.kifu/development/kifu.sqlite3` |
| test | 7412 | `~/.kifu/test/kifu.sqlite3` |
| demo | 7413 | `~/.kifu/demo/kifu.sqlite3` |

`--mode`、環境変数 `KIFU_ENV`、起動方法の既定値の順に優先します。
`bin/kifu --mode production` と `kifu` は同じデータを開きます。同じモードのWebサーバーは一つだけ起動してください。MCPは同時に使えます。
testのデータも終了後に残ります。

### デモを試す

`kifu --mode demo --web` で[デモ画面](http://127.0.0.1:7413)を開き、「今週のボード」タブを選ぶとサンプルのかんばんを操作できます。

**デモでの変更は次の起動時に破棄されます。** WebサーバーやMCPの起動時と、起動中のデモを `--web` で再度開いたときに、[同梱のYAML](backend/internal/persistence/sqlite/demo.yaml)からデモ専用DBを復元します。ブラウザの再読み込みだけではリセットされません。変更を残すには `test` など他のモードを使ってください。

### 設定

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
- イシューにはプレーンテキストの本文と、サブイシューから独立したTodoを追加できます。「＋ Todoを追加」で項目を増やし、不要な行は「×」で削除して保存します。
- かんばんでは列がイシューのステータスを表します。カードのチェックを切り替えると完了数と進捗バーが更新されます。全件チェックしてもイシューのステータスは変わりません。
- カードを別の列へドラッグするとステータスが変わります。同じ列での並べ替えも保存されます。順序はビュー間で共通です。タイトルをクリックして詳細画面からステータスを変えることもできます。
- イシューの編集画面でタグを空白かカンマで区切って入力できます。タグをクリックすると同じタグのイシューを一覧できます。
- イシューの詳細には作成日時と完了日時を端末の現地時間で表示します。WebとMCPでは `created_at`、`completed_at` をUTCで自動記録します。完了を取り消すと完了日時が消え、再度完了すると新しい時刻になります。アーカイブやタイトルの変更では日時を維持します。旧版で記録されなかった日時は「不明」です。
- タイトルをクリックすると、編集・アーカイブ・復元ができます。アーカイブは対象の `archived_at` だけを変更し、ステータスと子要素を保持します。
- 「表示」でリスト・かんばん・スケジュールを切り替え、「絞り込み」でクエリを設定します。タブの右の「＋」で現在の設定をビューに保存できます。
- 保存したビューはアイコン付きのタブで表示します。クリックまたは左右キーで切り替えると、表示方法とクエリが復元されます。「表示」内の「ビューを編集」で変更・アーカイブできます。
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
- `save_item` は新規作成または全項目の置き換えです。作成例は `{"kind":"issue","title":"見積を確認","status":"todo","body":"条件を確認する","todos":[{"title":"金額を確認","done":false}],"tags":["見積","確認"]}` です。更新時は最新の項目を読み、IDと維持したい値も含めて送信してください。
- `list_comments` に `{"item_id":7}` を渡すと、その項目のコメントが投稿順で返ります。
- `add_comment` に `{"item_id":7,"body":"確認します"}` を渡すとスレッドを作成します。返信には同じ項目の親コメントの ID を `thread_id` に追加します。コメントは `save_item` の置き換え対象に含まれません。
- `archive_item` は `{"id":1,"archived":true}` でアーカイブし、`false` で復元します。

MCPクライアントには選択した環境のデータを読み書きする権限があります。試すときは `test` を指定してください。

### Skills over MCP

[Skills拡張](https://github.com/modelcontextprotocol/ext-skills/blob/main/specification/beta/skills.mdx)に対応したクライアントは、`skills/list` と `skills/get` で棋譜のスキルを検出し、`resources/read` で `skill://kifu/SKILL.md` を取得できます。[操作手順](backend/internal/transport/mcp/skills/kifu/SKILL.md)はサーバーに同梱しています。拡張に対応していないクライアントでも上記のツールを使えます。

## 開発時のチェック

- `front/` に Solid の画面と npm の設定があります。
  - `src/app/` で画面を組み立て、選択中のビューとデータを管理します。
  - `src/features/` に機能ごとの TSX と CSS Modules をまとめます。共通のデザインは `src/design/`、通信処理は `src/api/`、自動生成した型は `src/generated/` に置きます。ビルド先は `backend/dist/` です。
- `backend/main.go` が SQLite を開き、`internal/app` で各サービスを組み立てます。
  - HTTP（`internal/transport/http`）と MCP（`internal/transport/mcp`）は同じサービスを呼び出します。
  - `internal/domain/` の `item` が共通の保存・検索・アーカイブを担当します。`initiative`、`project`、`issue`、`view` に種類別のルールを置きます。通常の編集とかんばん移動には、同じ `issue.State.CompletionTime` を使います。
  - 各サービスが必要な操作を `Repository` インターフェースに定義し、`internal/persistence/sqlite` が実装します。コメントと返信は `comment` が担当します。
- `tools/bindings/` にRustの型生成プログラムがあります。

APIの型を変更したら、Goの構造体と `tools/bindings/src/main.rs` のRust定義を合わせて更新し、`front/` で `npm run bindings` を実行して `front/src/generated/bindings.ts` を再生成してコミットしてください。Rustとts-rsは型生成時にのみ必要です。

GitHub Actionsはmainへのpush、バージョンタグのpush、プルリクエストで以下を確認します。

- フロントエンドは `front/` で `npm ci` 後に `npm run lint`（Oxlint）、`npm run fmt:check`（Oxfmt）、型の再生成差分、`npm run typecheck`、`npm run build` を確認します。整形には `npm run fmt` を使います。
- Rustは `tools/bindings/` で `cargo fmt --check` と `cargo clippy --locked -- -D warnings` を実行します。
- Goは画面のビルド後に `backend/` で `gofmt -l .` の出力が空であること、`go vet ./...` と `go test ./...` の成功を確認します。

## 依存関係の自動更新

[Dependabot](.github/dependabot.yml) が毎日、通常の更新を確認します。公開から npm と Go Modules は7日、GitHub Actions・Cargo・Docker は1日待ちます。Dependabot のセキュリティ更新はこの待機の対象外です。

npm は [front/.npmrc](front/.npmrc) でも `min-release-age=7` を指定しています。Go の待機設定は Dependabot に適用され、手動の `go get` には適用されません。

[CI](.github/workflows/ci.yml) では通常のテストと並行して zizmor でワークフローと Dependabot 設定を検査します。両方が成功すると、このリポジトリから main に向けた Dependabot の通常の PR を、テストしたコミットに限って自動で squash マージします。メジャー更新も対象です。マージ後は main の CI を明示的に起動し、成功後にパッチリリースします。

## データベースの更新

WebとMCPの起動時に、選択した環境のSQLiteに対して `backend/internal/persistence/sqlite/migrations/` の未適用のSQLを番号順に実行します。適用した番号と日時は `schema_migrations` に記録します。旧版の `user_version = 1` は初期スキーマ適用済みとして扱います。

スキーマ変更は次の連番で `004_add_example.sql` のようなファイルを追加します。適用済みのファイルは変更せず、修正も新しいファイルにします。起動時に未適用の変更をまとめてトランザクションで処理するため、SQLにはトランザクション制御を含めないでください。失敗するとその起動での変更を取り消し、起動を中止します。

## リリース

main への push（PRのマージを含む）で CI が成功すると、GitHub Actions がパッチ番号を上げ、Homebrew Formula と Git タグをまとめて更新します。連続した push では最新の main を対象とします。

機能追加などで `VERSION` を公開済みの番号より大きくしておくと、その番号をそのまま使います。手動で番号を上げるときは Actions の CI から Run workflow で main と `minor` などを選びます。自動更新の push には `GITHUB_TOKEN` を使うため、そのコミットやタグから新たな CI は起動しません。
