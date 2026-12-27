# MCP 連携

[README](../README.md) / MCP 連携

**目次**

- [接続](#接続する)
- [ツール一覧](#ツール一覧)
- [作成と検索](#イシューを作成して検索する)
- [更新](#既存の項目を更新する)
- [TODO](#todo-をチェックする)
- [確認事項](#確認事項を追加して回答を読む)
- [保存ビュー](#保存ビューを使う)
- [コメント](#コメントと返信)
- [アーカイブ](#アーカイブと復元)
- [Skills over MCP](#skills-over-mcp)

棋譜の MCP サーバーは、標準入出力（stdio）でクライアントと通信します。Web サーバーを起動しなくても使えます。同じ[モード](setup.md#モードと保存先)を選べば、ブラウザでも同じ項目を開けます。

## 接続する

> [!IMPORTANT]
> 接続したクライアントは、選んだモードのデータを読み書きできます。以下の例では通常の作業用データから独立し、再起動後も変更が残る `test` を使います。`demo` では MCP サーバーの起動時にサンプルデータが復元されます。

1. [棋譜をインストール](../README.md#クイックスタート)し、Docker を起動します。初回は `kifu build` を先に実行しておくと、接続時のビルドを省けます。
2. stdio 対応のクライアントに、次の設定を追加します。クライアントから `kifu` と `docker` を実行できることを確認してください。

```json
{
  "mcpServers": {
    "kifu": {
      "command": "kifu",
      "args": ["--mode", "test", "mcp"]
    }
  }
}
```

3. クライアントから「棋譜に『配色を確認する』というイシューを『やる』で 1 件作成し、ID を教えて」と依頼します。
4. ターミナルで `kifu --mode test --web` を実行し、[テスト用の画面](http://127.0.0.1:7412/) で同じ ID とタイトルを確認します。すでに開いている場合はページを再読み込みします。

普段の作業用データに接続するには、設定の `test` を `production` に変更し、クライアントから再接続します。

## ツール一覧

| ツール | 用途 | 主な引数 |
| --- | --- | --- |
| `get_config` | 接続中のモード、Web の初期検索条件、確認事項の参照先一覧を確認 | なし |
| `list_calendars` | 営業日カレンダーの一覧と ID を確認 | なし |
| `preview_recurrence` | [繰り返し条件](cli.md#一部だけを更新する)から次の期限を最大5回分確認 | `due`、`recurrence`、既存の場合は `id` |
| `list_items` | 項目の検索 | `kind`、`id`、`query` |
| `save_item` | 項目の新規作成・更新 | `kind`、`title`、更新時は `id` と `version` を含む編集内容全体 |
| `check_todo` | TODO のチェック・解除 | `id`、`version`、`index`、`title`、`done` |
| `run_view` | 保存した条件でイシューを検索 | ビューの `id` |
| `archive_item` | アーカイブ・復元 | `id`、`archived` |
| `list_comments` | コメントを投稿順に取得 | `item_id` |
| `add_comment` | スレッドの作成・返信 | `item_id`、`body`、返信時は `thread_id` |
| `search_icons` | Lucide の名前、英語のキーワード、主な日本語のタスク名で検索。例として `{"query":"不具合"}` で返る `:bug:` をタイトル、本文、コメントに使えます。続きは `next` を `offset` に指定します。 | `query`、`offset` |
| `search` | [全文検索](usage.md#全文検索と直接リンク)。続きは `next` を `offset` に指定 | `query`、`offset` |
| `list_activity` | 変更履歴の取得 | `item_id`、`source`、`before` |
| `list_reviews` | 未確認の質問や回答の検索 | `issue_id`、`id`、`state`、`query` |
| `wait_reviews` | 説明・実行依頼を受け取る | `keys` |
| `create_review` | イシューに確認事項を追加 | `issue_id`、`question`、`platform`、`path`、`body`、`format`、`kind`、`options` または `choices`、`previous_id`、`reviewer_id` |

項目の `kind` には `initiative`、`project`、`issue`、`view` を指定できます。以下の JSON は各ツールに渡す引数です。例の ID と版番号は、実際に取得した値に置き換えてください。

## イシューを作成して検索する

新規作成時は `save_item` に `id` と `version` を渡しません。次の例では、タグと TODO を付けたイシューを作成します。

```json
{
  "kind": "issue",
  "title": "見積を確認する",
  "status": "todo",
  "body": "見積の条件を確認する",
  "todos": [{ "title": "金額を確認する", "done": false }],
  "tags": ["見積", "確認"]
}
```

次の引数で `list_items` を呼び出すと、「見積」タグのある「やる」のイシューが `items` 配列に返されます。画面と同じ[絞り込み条件](usage.md#絞り込み)を使えます。

```json
{ "kind": "issue", "query": "tag:見積 status:todo" }
```

## 既存の項目を更新する

個人用で名簿がないときは `user` に `自分` を指定します。実績工数は `actual_hours` に時間単位で指定します。旧形式の `hours` は実績に算入しません。

担当者は `get_config` の `users` から選びます。`save_item` の `assignments` に、たとえば `[{"user":"XXX XX","actual_hours":3},{"user":"X XX","actual_hours":2.5}]` のように担当者と実績工数（時間）を全員分渡します。省略すると現在の分担が残り、空配列で全員を外せます。

**`save_item` は分担以外の編集可能な値をすべて置き換えます。** タイトルだけを変更するときも、保持したい本文、タグ、期限、作業予定期間（`planned_start` と `planned_end`）、親、TODO などを一緒に渡してください。

1. `list_items` に `{"id":7,"query":"archived:all"}` を渡し、対象の最新版を取得します。同名の項目が複数ある場合は ID を確認します。
2. 取得した `id`、`version`、`kind` を保持し、変更したい箇所だけを編集して `save_item` に渡します。
3. 競合したら、もう一度 `list_items` を呼び、最新の内容に自分の変更を反映します。古いデータの版番号だけを差し替えて再送すると、別の画面で保存された変更が失われます。

コメントやアーカイブ状態は専用のツールで変更します。通常の保存では変更されません。

## TODO をチェックする

`check_todo` にイシューの ID と版番号、0 から数えた TODO の位置、現在のタイトル、チェック後の状態を指定します。

```json
{ "id": 7, "version": 1, "index": 0, "title": "金額を確認する", "done": true }
```

対象の TODO だけが更新され、イシューの版番号が上がります。解除するには最新の `version` と `"done": false` を指定します。TODO の追加や削除には `save_item` を使います。

## 確認事項を追加して回答を読む

実行指示付きの質問では `create_review` の `choices` に [CLI と同じ配列](cli.md#実行指示付きの確認事項) を渡し、`options` は省きます。パスワード認証や共同編集を使う場合は `reviewer_id` が必須です。回答は Web で確定します。元のスレッドから `wait_reviews` に作成結果の `wait_key` を `{"keys":["KEY1","KEY2"]}` の形で渡します。20 秒で `pending` が返ったら待ち直してください。`explain` は説明だけを返して再度待機し、`execute` は選んだ内容を依頼の範囲で実行します。受け取りは一度だけです。

### 通常の確認事項

追加の参照先は `get_config` の [`review_platforms`](setup.md#確認事項の参照先を追加する) で確認できます。出典が分かる場合は[プラットフォーム別の形式](usage.md#確認事項と回答履歴)で `"platform":"github","path":"example/books/pull/12"` のように指定します。出典が不明な場合は両方省略します。

`create_review` で同じイシューに複数の質問を追加できます。`reviewer_id` に名簿のユーザー ID を指定すると、回答者に通知が届き、本人だけが Web で回答できます。指定しなければ Web または [CLI](cli.md#確認事項と回答) で回答できます。MCP に回答用のツールはありません。

```json
{
  "issue_id": 7,
  "question": "見積に送料を含めますか？",
  "body": "<p>送料は一律 500 円です。</p>",
  "format": "html",
  "kind": "choice",
  "options": ["含める", "別に記載する"]
}
```

`format` は `text`（既定）、`html`、`ui` から選びます。`ui` のときは `body` に[対話型 UI](development.md#対話型-ui) の JSON を 1 行に 1 部品ずつ入れます。ほかの形式では `body` を省略できます。回答形式の `kind` は `approval`（既定、承認・差し戻し）、`choice`（選択式）、`text`（自由記述）から選びます。選択式のときだけ `options` に異なる選択肢を 2 件以上渡します。

- `list_activity` に `{"source":"mcp"}` を渡すと MCP からの変更が新しい順に 50 件まで返ります。続きは `next` の値を `before` に渡します。
- `list_reviews` の `query` では [Web と同じ条件](usage.md#確認事項と回答履歴)で検索できます。検索時は状態を指定しなければ未確認と回答済みの両方が対象です。
- `list_reviews` に `{}` を渡すと、アーカイブ済みを含む全イシューの未確認の質問が `reviews` 配列に返されます。
- `{"issue_id":7,"state":"all"}` でイシュー内の全件を、`{"id":2,"state":"answered"}` で確認事項 ID 2 の回答を取得できます。回答済みの質問には回答 `answer` と回答日時 `answered_at`、入力されていれば理由 `reason` が含まれます。
- 再確認するには、同じイシューで `create_review` に回答済みの確認事項の ID を `previous_id` として渡します。元の回答 1 件につき 1 件だけ再確認できます。

## 保存ビューを使う

`save_item` で保存したビューの ID を `run_view` に渡すと、設定と該当するイシューをまとめて取得できます。`schedule` のビューでは、リリース日を設定したイシューだけが対象です。

```json
{ "kind": "view", "title": "見積の確認", "mode": "list", "query": "tag:見積 status:todo" }
```

たとえば `run_view` に `{"id":8}` を渡すと、ID 8 の設定が `view` に、検索結果が ID 順で `items` に返されます。`get_config` で確認できる Web の初期検索条件は、自動では適用されません。

## コメントと返信

目標、プロジェクト、イシューにコメントできます。

- `list_comments` に `{"item_id":7}` を渡すと、ID 7 の項目のコメントが返されます。
- `add_comment` に `{"item_id":7,"body":"期限を確認します"}` を渡すと、新しいスレッドが作成されます。
- 返信する場合は、同じ項目でスレッドを開始したコメントの ID を `thread_id` に指定します。たとえば最初のコメントが ID 3 なら、`{"item_id":7,"thread_id":3,"body":"確認しました"}` を渡します。

## アーカイブと復元

`archive_item` に `{"id":7,"archived":true}` を渡すとアーカイブされます。復元するには `archived` を `false` にします。ステータスと子要素は変わりません。

## Skills over MCP

[Skills 拡張](https://github.com/modelcontextprotocol/ext-skills/blob/main/specification/beta/skills.mdx)に対応したクライアントでは、`skills/list` と `skills/get` で棋譜のスキルを検出し、`resources/read` で `skill://kifu/SKILL.md` を取得できます。[操作手順](../backend/internal/transport/mcp/skills/kifu/SKILL.md)はサーバーに同梱しています。拡張に対応していないクライアントでも、上記のツールを使えます。
