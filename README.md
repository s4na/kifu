# 棋譜 / Kifu

棋譜は、Mac 上で動くタスク管理アプリです。Web 画面と MCP サーバーはどちらも Docker で動き、Go で実装した共通の処理を通じて SQLite のデータを読み書きします。画面には Solid 2 と [UI SDK](https://ui-sdk.dev/) を使っています。

![列でステータスを示し、カードでTodoの進捗を確認できるかんばん](docs/screenshots/kanban.png)

<details>
<summary>イシューの詳細・音声入力・リスト・スケジュール・デザインシステムを見る</summary>

### イシューの詳細

![イシューの本文と Todo が左側に、コメントがスレッドごとに右側に並ぶ詳細画面](docs/screenshots/issue.png)

### 音声入力

![文字起こしの結果を確認・修正して入力欄に反映する画面](docs/screenshots/voice.png)

### リスト

![イシューとサブイシューの階層を表示したリスト](docs/screenshots/list.png)

### スケジュール

![期限ごとにイシューをまとめたスケジュール](docs/screenshots/schedule.png)

### デザインシステム

![棋譜の色・文字・余白・共通部品](docs/screenshots/design.png)

</details>

## 同じ項目を同時に編集したとき

編集中に別の画面や MCP から同じ項目が更新されると、古い内容での保存は拒否されます。入力は編集画面に残ります。変更した内容をコピーし、「キャンセル」で閉じてから、もう一度開いて最新の内容に反映してください。かんばんでの移動と Todo のチェックも競合の判定に含まれます。

![競合したときに入力内容とメッセージが残る編集画面](docs/screenshots/conflict.png)

## スレッド形式のコメント

保存したイニシアチブやプロジェクトの詳細を開くには、サイドバーで名前の横にある「…」を押します。イシューの場合はタイトルをクリックします。コメントは詳細画面の右側に、画面が狭い場合は下部に表示されます。

- コメントを入力して「投稿」を押すと、新しいスレッドが作成されます。⌘ + Enter でも投稿できます。改行するには Enter キーを押します。
- 「返信」を押し、本文を入力して「返信を投稿」を押します。返信は元のコメントの下に投稿順に並びます。「×」を押すと、入力した本文を残したまま返信先を解除できます。
- コメントは投稿と同時に保存されます。詳細画面で「キャンセル」を押しても、投稿したコメントは消えません。アーカイブ後も履歴は残ります。MCP などからの投稿を読むには「更新」を押します。

## 音声入力

タイトル、本文、Todo、コメントの入力欄にあるマイクのアイコンを押して話します。話し終えて約1.6秒間無音が続くか、録音開始から60秒が経つと、録音が自動で止まります。途中で止めるには「録音を停止」を押します。録音が終わると、音声が Codex に送信されます。

- 文字起こしの結果を確認し、必要に応じて修正します。「入力欄に反映」または Enter キーを押すと、カーソルの位置に文字が挿入されます。範囲を選択していた場合は、選択した部分が置き換わります。
- 入力欄に反映した後で「保存」を押します。コメントの場合は「投稿」または「返信を投稿」を押します。
- Esc キーまたは「キャンセル」を押すと、元の入力内容を変えずに音声入力を終了できます。録音中にキャンセルすると、音声は送信されません。送信後は取り消せません。
- 音声入力には Mac の Command Line Tools と、音声入力に対応した Codex が必要です。ブラウザでマイクの使用を許可し、ChatGPT アカウントで Codex にログインしてください。Codex は ChatGPT.app、Codex.app、PATH 上のネイティブ版の順に検索されます。認証情報はファイル（既定では `~/.codex/auth.json`）に保存してください。

文字起こしには [Codex App Server](https://developers.openai.com/codex/app-server) の音声入力対応モデルを使い、ChatGPT プランの利用枠を消費します。API キーには切り替わりません。音声は端末外に送信されますが、棋譜の DB には保存されません。音声を処理するコンテナではログの保存も無効になっています。

Mac の `bin/voice.py` が録音ごとに一時セッションを作ります。Docker には認証ファイルを渡しません。ブラウザから任意の RPC は指定できません。文字起こし用のセッションでは、ユーザーの MCP 設定やプロジェクトは読み込まれず、ツールの実行要求は拒否されます。macOS のサンドボックスで、子プロセスの起動と一時領域外への書き込みを制限します。サンドボックスを起動できない場合は音声入力を中止します。

## デザインシステム

棋譜を起動して `/design`（[本番](http://127.0.0.1:7410/design)・[開発](http://127.0.0.1:7411/design)・[デモ](http://127.0.0.1:7413/design)）を開くと、アプリと同じ部品を操作できます。

- [配色](front/src/design/tokens.css)は白黒を基本とし、進行中・待機・完了の区別や、フォーカスとエラーの表示に色を使います。本文14px、補足12px、見出し21px、余白の基本単位は4pxです。
- [部品](front/src/design/ui.tsx)と[スタイル](front/src/design/components.module.css)は画面間で共有します。スタイルは CSS Modules を使い、共通変数と[基本スタイル](front/src/design/base.css)だけを全体に適用します。アイコンと見た目は棋譜で定義し、タブなどの操作に UI SDK を使います。かんばんのステータスは列見出しに表示します。

## 起動

Docker Desktopなど、MacのホームディレクトリをマウントできるローカルのDocker環境を起動してください。

```sh
brew tap s4na/kifu https://github.com/s4na/kifu.git
brew install s4na/kifu/kifu
kifu --web
```

`kifu --web` を実行すると、サーバーの起動後に[本番の画面](http://127.0.0.1:7410)が Chrome で開きます。Chrome が使えない場合は既定のブラウザで開きます。ブラウザを開かずにサーバーを起動するには、`kifu` を実行します。

同じモードのサーバーがすでに起動している場合、`--web` でそのサーバーの画面を開けます。[デモ](#デモを試す)では、このときデータが初期化されます。

```sh
kifu --mode demo --web
kifu --mode test --web
kifu --mode dev --web
kifu --mode prd --web
```

初回は Docker イメージのビルドに時間がかかり、インターネット接続も必要です。事前に `kifu build` でビルドしておくと、起動時の待ち時間を短縮できます。サーバーは Ctrl+C で停止します。

リポジトリからは `bin/kifu --web` で[開発用の画面](http://127.0.0.1:7411)を起動します。ビルド時にGoのテストも実行します。

### 自動リロード

Mac の Command Line Tools がある場合、Webサーバーの起動中に変更を監視します。

- 開発・デモでは `front/` の JS・TS・CSS・HTML、`backend/` の Go・SQL・デモデータ、Dockerfile、VERSION などの変更を検知します。生成物の `dist/` と `node_modules/` は対象外です。
- 本番ではバージョン変更を監視します。Homebrew 版は `brew upgrade s4na/kifu/kifu` で切り替わったインストール先を読み込みます。自動でダウンロードはしません。
- test、MCP、単発の `build` では監視しません。

ビルド中も、ビルドに失敗した場合も、現在のバージョンを引き続き使えます。ビルドに成功すると、同じポートで新しいコンテナに切り替わります。編集中や録音中は、編集画面やタブを閉じてから数秒後に切り替わります。ページが再読み込みされ、選択中のビュー、表示モード、絞り込み条件が復元されます。切り替え中は一時的に接続が途切れます。デモでは自動再起動の際もデータが初期化されます。

## バージョン

`kifu --version`（リポジトリでは `bin/kifu --version`）で確認できます。
バージョンは `MAJOR.MINOR.PATCH` 形式です。互換性が失われる変更では `MAJOR`、機能追加では `MINOR`、修正では `PATCH` が上がります。Gitタグは `v0.2.0` の形式です。

## 環境の切り替え

| モード | ポート | データベース |
| --- | --- | --- |
| production / prd（Homebrewの既定） | 7410 | `~/.kifu/production/kifu.sqlite3` |
| development / dev（リポジトリの既定） | 7411 | `~/.kifu/development/kifu.sqlite3` |
| test | 7412 | `~/.kifu/test/kifu.sqlite3` |
| demo | 7413 | `~/.kifu/demo/kifu.sqlite3` |

`--mode` の指定が優先されます。省略すると環境変数 `KIFU_ENV` の値が使われ、これも未設定なら起動方法ごとの既定値が使われます。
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

- サイドバーの「＋」でイニシアチブやプロジェクトを作成します。プロジェクトの親にはイニシアチブを指定できます。親の指定は任意です。
- プロジェクトを選んで「イシューを追加」を押すと、そのプロジェクトが親に設定されます。イシューの行やカードにある「＋」を押すと、サブイシューを作成できます。
- イシューの本文はプレーンテキストで入力します。サブイシューとは別に、作業のチェックリストとして Todo を追加できます。「＋ Todoを追加」で項目を増やし、不要な行は「×」で削除して保存します。
- かんばんでは列がイシューのステータスを表します。カード上で Todo にチェックを入れたり外したりすると、完了数と進捗バーが更新されます。すべての Todo にチェックを入れてもイシューのステータスは変わりません。
- カードを別の列へドラッグするとステータスが変わります。同じ列での並べ替えも保存されます。カードの順序は、どのかんばんでも共通です。タイトルをクリックして詳細画面からステータスを変えることもできます。
- イシューの編集画面でタグを空白かカンマで区切って入力できます。タグをクリックすると同じタグのイシューを一覧できます。
- イシューの詳細画面では、作成日時と完了日時が端末のタイムゾーンに合わせて表示されます。Web と MCP のどちらで操作しても、`created_at` と `completed_at` には UTC で日時が記録されます。旧版で記録されなかった日時は「不明」と表示されます。
- 完了を取り消すと完了日時が消え、再び完了にするとその時点の日時が記録されます。アーカイブやタイトルの変更では、作成日時も完了日時も変わりません。
- タイトルをクリックすると、編集・アーカイブ・復元ができます。アーカイブすると対象の `archived_at` だけが更新され、ステータスと子要素は変わりません。
- 「表示」でリスト・かんばん・スケジュールを切り替え、「絞り込み」でクエリを設定します。タブの右の「＋」で現在の設定をビューに保存できます。
- 保存したビューはアイコン付きのタブで表示します。クリックまたは左右キーで切り替えると、表示方法とクエリが復元されます。「表示」内の「ビューを編集」で変更・アーカイブできます。
- 条件を空白で区切ると、すべての条件に一致するイシューだけが表示されます。例えば `under:12 status:waiting 見積` では、ID 12 の配下にあるイシューのうち、ステータスが「まってる」で、タイトルに「見積」を含むものが表示されます。

| 条件 | 指定方法 |
| --- | --- |
| ステータス | `status:backlog`（いつかやる）、`status:todo`（やる）、`status:in_progress`（やってる）、`status:waiting`（まってる）、`status:done`（完了） |
| タグ | `tag:UI tag:デザイン` で両方のタグを持つイシュー |
| 期限 | `due:2026-12-15` |
| 指定した項目の配下にあるすべての階層 | `under:12`（ID 12 自体は除く） |
| アーカイブ | 既定ではアーカイブ済みの項目を除外。`archived:true` でアーカイブ済みの項目のみ、`archived:all` ですべての項目を表示 |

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
- `save_item` に ID を指定しなければ、新しい項目が作成されます。イシューの作成例は `{"kind":"issue","title":"見積を確認","status":"todo","body":"条件を確認する","todos":[{"title":"金額を確認","done":false}],"tags":["見積","確認"]}` です。
- `save_item` に ID を指定すると、その1件の編集可能な値がすべて置き換わります。更新する直前に `list_items` で最新のデータを取得してください。`save_item` には、その `id` と `version` に加え、種類などの変更しない値もすべて渡します。競合したら最新の項目を再取得し、意図した変更だけを反映してください。
- `list_comments` に `{"item_id":7}` を渡すと、その項目のコメントが投稿順で返ります。
- `add_comment` に `{"item_id":7,"body":"確認します"}` を渡すとスレッドが作成されます。返信するときは、同じ項目のスレッドで最初に投稿されたコメントの ID を `thread_id` に指定します。`save_item` で項目を更新しても、コメントは変わりません。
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

### API の型を更新する

Solid から呼び出す JSON API のルートと入出力型は、Go の [JSONRoutes](backend/internal/transport/http/json.go) で管理します。ルートや構造体を変更したら、リポジトリのルートで次のコマンドを実行し、生成された [bindings.ts](front/src/generated/bindings.ts) もコミットしてください。

```sh
npm --prefix front ci
npm --prefix front run bindings
npm --prefix front run typecheck
```

`bindings` では、[Go の生成コマンド](backend/cmd/openapi/main.go) で OpenAPI 3.1 の仕様を出力し、`openapi-typescript` で TypeScript の型を生成します。新規作成時は `id` と `version` を省略し、更新時は両方を指定します。Solid では `openapi-fetch` が URL と HTTP メソッドに応じた型を使います。音声入力、再読み込み、デモの初期化、MCP は生成対象外です。

`openapi-typescript` が必要とする TypeScript 5 は `front/bindings` の npm ワークスペースに分けています。画面の型チェックには TypeScript 7 を使います。

仕様だけを確認する場合は、次のコマンドで Swagger UI を起動し、[ローカルのドキュメント](http://127.0.0.1:8081) を開いてください。API の実行と外部サービスによる仕様の検証は無効にしています。

```sh
npm --prefix front run openapi
docker run --rm -p 127.0.0.1:8081:8080 \
  -v "$PWD/front/bindings/openapi.json:/spec/openapi.json:ro" \
  -e SWAGGER_JSON=/spec/openapi.json -e VALIDATOR_URL=none \
  -e SUPPORTED_SUBMIT_METHODS='[]' docker.swagger.io/swaggerapi/swagger-ui
```

### CI のチェック項目

GitHub Actionsはmainへのpush、バージョンタグのpush、プルリクエストで以下を確認します。

- フロントエンドは `front/` で `npm ci` 後に `npm run lint`（Oxlint）、`npm run fmt:check`（Oxfmt）、型の再生成差分、`npm run typecheck`、`npm run build` を確認します。整形には `npm run fmt` を使います。
- Goは画面のビルド後に `backend/` で `gofmt -l .` の出力が空であること、`go vet ./...` と `go test ./...` の成功を確認します。

## 依存関係の自動更新

[Dependabot](.github/dependabot.yml) で依存関係の更新が毎日チェックされます。更新の対象になるのは、npm と Go Modules では公開から7日後、GitHub Actions・Docker では公開から1日後です。セキュリティ更新には待機期間がありません。

npm は [front/.npmrc](front/.npmrc) でも `min-release-age=7` を指定しています。Go の待機設定は Dependabot に適用され、手動の `go get` には適用されません。

[CI](.github/workflows/ci.yml) では通常のテストと並行して zizmor でワークフローと Dependabot 設定を検査します。両方が成功すると、このリポジトリから main に向けた Dependabot の通常の PR を、テストしたコミットに限って自動で squash マージします。メジャー更新も対象です。マージ後は main の CI を明示的に起動し、成功後にパッチリリースします。

## データベースの更新

1.0.0 に更新する前に、Web と MCP を両方停止し、対象の環境のデータディレクトリをバックアップしてください。初回起動時に既存の項目に `version = 1` が設定されます。移行後は旧版で起動できません。Web と MCP を同じバージョンで起動し、開いていたページを再読み込みしてください。

既存の項目を更新する `/api/save`、`/api/move`、`/api/check` は、取得時の `version` がない場合や版が古い場合に HTTP 409 を返します。新規作成、コメント、アーカイブと復元には版番号は不要です。

WebとMCPの起動時に、選択した環境のSQLiteに対して `backend/internal/persistence/sqlite/migrations/` の未適用のSQLを番号順に実行します。適用した番号と日時は `schema_migrations` に記録します。旧版の `user_version = 1` は初期スキーマ適用済みとして扱います。

スキーマを変更するには、`006_add_example.sql` のように次の連番で始まるファイルを追加してください。適用済みのファイルに修正が必要な場合も、新しいファイルに修正内容を書きます。起動時に未適用の変更をまとめてトランザクションで処理するため、SQLにはトランザクション制御を含めないでください。失敗するとその起動での変更を取り消し、起動を中止します。

## リリース

main への push（PRのマージを含む）で CI が成功すると、GitHub Actions がパッチ番号を上げ、Homebrew Formula と Git タグをまとめて更新します。連続した push では最新の main を対象とします。

機能追加などで `VERSION` を公開済みの番号より大きくしておくと、その番号をそのまま使います。手動で番号を上げるときは Actions の CI から Run workflow で main と `minor` などを選びます。自動更新の push には `GITHUB_TOKEN` を使うため、そのコミットやタグから新たな CI は起動しません。
