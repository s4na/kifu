# 棋譜 / Kifu

[![CI](https://github.com/s4na/kifu/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/s4na/kifu/actions/workflows/ci.yml)

棋譜は、**ブラウザ、CLI、AI アシスタントで同じタスクを管理できる** Mac 向けのアプリです。データは Mac 上の SQLite に保存されます。

## 目次

- **はじめに**　[クイックスタート](#クイックスタート) · [デモを試す](#デモを試す) · [完了ペース](#完了ペースを見る)
- **タスク管理**　[イシューを作る](#イシューを作る) · [スプリント](#スプリントで作業予定期間を決める) · [プロジェクトの進捗](#イニシアチブで進捗を見る) · [かんばんの未確認件数](#かんばんで未確認の件数を見る) · [確認事項と回答履歴](#確認事項と回答履歴)
- **操作と連携**　[音声で操作する](#音声で操作する) · [コマンドライン](#コマンドライン) · [MCP 連携](#mcp-連携)
- **参考資料**　[アーキテクチャ](#アーキテクチャ)（[Go](#go-のバックエンド) · [TypeScript](#typescript-と-solid-のフロントエンド) · [型生成](#go-から-typescript-への型生成)） · [ドキュメント一覧](#ドキュメント) · [起動と設定](docs/setup.md) · [開発ガイド](docs/development.md) · [ライセンス](#ライセンス)

![棋譜のかんばん。「本の検索を改善する」に未確認が1件、「本棚の表示を整える」に2件ある](docs/screenshots/kanban.png)

- 起動時の**ダッシュボード**では、期限切れ、今日が期限・リリース日のイシュー、未確認の依頼、作業予定を確認できます。[完了ペース](#完了ペースを見る)では、直近 2 週間から 1 年までの作業量を完了件数で比べられます。
- **リスト**で親子関係を整理し、**かんばん**で進捗を、**スケジュール**で再開予定日と期限を、**ガントチャート**で作業予定期間を確認できます。
- 「レビュー待ち」や「今週のボード」など、よく使う絞り込みと表示方法をタブに保存できます。
- [MCP](docs/mcp.md) で AI アシスタントにイシューの検索や更新、コメントの投稿を依頼できます。

## クイックスタート

Mac に [Homebrew](https://brew.sh/ja/) をインストールし、Docker Desktop などのローカル Docker 環境を起動します。次のコマンドで棋譜をインストールします。

```sh
brew tap s4na/kifu https://github.com/s4na/kifu.git
brew install s4na/kifu/kifu
```

インストール後は、[デモ](#デモを試す)か[自分のタスクを管理する画面](#イシューを作る)を起動してください。初回起動にはインターネット接続が必要です。Docker イメージのビルドが終わると、ブラウザで画面が開きます。終了するには、サーバーを起動したターミナルで **Ctrl+C** を押します。

- **起動**　`kifu --web` でダッシュボードが開きます。[起動できないとき](docs/setup.md#困ったとき)は Docker の起動を確認し、`kifu build` でビルドの失敗箇所を確認します。
- **更新**　`brew upgrade s4na/kifu/kifu` で更新し、`kifu --version` で確認します。1.0.0 より前の版を使っている場合は、先に [データを退避](docs/setup.md#アップデート)してください。

## デモを試す

[デモ画面](http://127.0.0.1:7413/)では、読書アプリの開発を例に、3 つのイニシアチブ、6 つのプロジェクト、サブイシューを含む 36 件のイシューとアーカイブ済みの 1 件を用意しています。「すべてのイシュー」で一覧を並べ替えたり、イニシアチブを選んでプロジェクトの進捗を比べたりできます。

```sh
kifu --mode demo --web
```

1. 「すべてのイシュー」から「今週のボード」を開き、「やってる」列の「本棚の表示を整える」を探します。
2. 「実機で確認」にチェックを入れます。Todo は 3 件とも完了し、カードは「やってる」列に残ります。
3. カードを「完了」列にドラッグします。「公開スケジュール」は今日の位置から開きます。期限が昨日以前のイシューは上にスクロールすると確認できます。
4. 「作業計画」を開きます。[ガントチャート](docs/usage.md#スケジュールとガントチャート)では、横棒が作業予定期間、ひし形が期限です。

「本棚の表示を整える」はアオが 3 時間、ミドリが 2.5 時間の分担で、合計 5.5 時間です。回答履歴、アクティビティ、アーカイブにもサンプルがあります。

デモには 9 スレッド、計 27 件のコメントがあります。[「本棚の表示を整える」](docs/screenshots/issue.png)を開くと、表紙のサイズについて相談し、試作画面で確認するまでのやり取りを読めます。

> [!NOTE]
> デモのデータは Web または MCP の起動時に初期化されます。CLI のコマンドを続けて実行すると、変更は残ります。起動中に `kifu --mode demo --web` をもう一度実行しても初期化されます。ブラウザでページを再読み込みするだけなら変更は残ります。

## 完了ペースを見る

ダッシュボードで **2 週間・1 か月は日別、3 か月・6 か月は週別、1 年は月別**に完了件数を確認できます。棒を押すと、その期間に完了したイシューの一覧が開きます。縦線と目盛りは 1 週間ごとの区切りです。

1 日平均は、選んだ期間の完了件数をその期間の日数で割った値です。増減は直前の同じ日数と比べた件数です。たとえば、直近 14 日間に 21 件、その前の 14 日間に 16 件完了した場合は、1 日平均 1.5 件、前の期間より 5 件増と表示されます。

## イシューを作る

自分のタスクを登録するときは、デモとは別の[作業用の画面](http://127.0.0.1:7410/)を開きます。

```sh
kifu --mode production --web
```

Homebrew 版では、環境変数 `KIFU_ENV` が未設定なら `kifu --web` でも同じ画面が開きます。

サイドバーの検索欄にタイトルの一部か ID を入力すると、イシュー、プロジェクト、イニシアチブを直接開けます。確認事項を作るときや、ビューで対象を絞り込むときも検索して選べます。

「イシューを追加」を押し、タイトルを入力して「保存」を押します。プロジェクトは後から指定できます。編集画面の[「親」欄](docs/screenshots/parent-search.png)にタイトルの一部か ID を入力すると、候補を最大 12 件まで表示します。

リストは ID、タイトル、ステータス、Todo の完了数と総数、タグ、担当者ごとの工数、合計工数、期限を表で表示します。サブイシューのタイトルは親の下に字下げして表示します。

列見出しを押すたびに、昇順、降順、元の順に切り替わります。並べ替えてもサブイシューは親の下に残ります。

タイトルや ID、行の余白を押すと編集画面が開きます。「最大化」を押すと、サイドバーのある詳細ページで編集を続けられます。詳細ページでは上部の「保存」を押します。ステータスの変更、タグでの絞り込み、サブイシューの追加は表から直接操作できます。

作業を一時中断するときは、イシューに「再開予定日」を設定できます。リストやかんばんで、ほかの人にもいつから作業を再開する予定か伝わります。

編集画面では、本文、期限、リリース日、関連URL、Todo を編集したり、コメントを投稿したりできます。本文には画像を貼り付けられます。本文やコメントに `#7` と入力すると、プレビューや投稿後には [イシュー 7 のタイトルがリンクになります](docs/usage.md#全文検索と直接リンク)。「プレビュー」で Markdown と Mermaid の図を確認できます。編集画面の外をクリックすると閉じます。未保存の変更や投稿前のコメントがあるときは、破棄するかどうかを確認できます。

[リスト](docs/screenshots/list.png)では行を押して編集し、[スケジュール](docs/screenshots/schedule.png)では今日を起点に期限を確認できます。[詳細画面](docs/screenshots/issue.png)の「リンクをコピー」で同じ Mac から開ける URL を取得できます。

`~/kifu.yaml` の `users` に[担当者を登録](docs/setup.md#担当者を登録する)して Web サーバーを再起動すると、1 件のイシューに複数人を割り当てて、それぞれの予定工数を時間単位で入力できます。

### 検索と復元

| やりたいこと | 操作と対象 |
| --- | --- |
| [全文検索](docs/usage.md#全文検索と直接リンク) | ⌘K で本文、コメント、確認事項や回答理由を検索できます。アーカイブ済みの項目も対象です。 |
| [下書きの復元](docs/usage.md#イシューを整理する) | 同じブラウザでイシューを開き、「下書きを復元」を押します。自動保存の対象はタイトル、本文、本文に貼った未送信の画像です。 |
| [変更の取り消し](docs/usage.md#アクティビティ) | 「アクティビティ」の「取り消す」で、項目ごとに直近 1 回の変更を戻せます。MCP の編集も対象です。コメントや回答は戻せません。 |
| [バックアップと復元](docs/setup.md#バックアップと復元) | デモ以外は SQLite と画像の自動バックアップが直近 7 世代分残ります。復元するモードの Web と MCP を停止し、開いていたタブを閉じてから `kifu backup list` で復元元を選びます。 |

## スプリントで作業予定期間を決める

イニシアチブ、プロジェクト、イシューの[編集画面](docs/screenshots/period.png)で、作業予定の開始日と終了日を直接入力できます。「今のスプリント」「次のスプリント」「スプリントを指定」を使うと、日付が自動で入ります。片方の日付だけ手直しして保存することもできます。イシューの期限は別に設定できます。

既定では水曜日から火曜日までの 1 週間です。サイドバーの[スプリント設定](docs/screenshots/sprints.png)で、開始曜日と長さ（1 週間または 2 週間）を変更できます。[年をまたぐときの数え方](docs/usage.md#スプリントと作業予定期間)も参照してください。

## イニシアチブで進捗を見る

サイドバーでイニシアチブを選ぶと、[プロジェクト別の進捗](docs/screenshots/initiative.png)が表示されます。サブイシューを含む全イシューのうち、完了した割合を示します。アーカイブしたプロジェクトとイシューは集計から外れます。

プロジェクト名を押すと、そのプロジェクトの[イシュー一覧](docs/screenshots/list.png)が開きます。

## かんばんで未確認の件数を見る

ステータスは各列の見出しで確認できます。「未確認」と「回答履歴」は、表示しているビューの上にモーダルで開きます。回答待ちの質問があるカードには、右上の淡い黄色のバッジに未確認の件数が表示されます。件数を押すと、そのイシューの質問だけが開きます。回答を記録して画面を閉じると件数が減り、残りが 0 件になると表示が消えます。

## 確認事項と回答履歴

イシューを開き、「確認事項」から質問を追加します。GitHub や Notion の参照先を添えると、回答履歴から元のページを開けます。Jira などの参照先も [`~/kifu.yaml` で追加](docs/setup.md#確認事項の参照先を追加する)できます。テキストや HTML で資料を添え、承認・差し戻し、選択式、自由記述から回答方法を選べます。

サイドバーの「未確認」には、すべてのイシューから回答待ちの質問が集まります。デモでは「本棚の表示を整える」の 2 案を見比べて回答できます。

![未確認一覧と、本棚の表示案を見比べて回答する画面](docs/screenshots/reviews.png)

「未確認」で質問や回答、理由を検索できます。例えば `platform:github path:example/books state:answered` で特定のリポジトリの回答を振り返れます。サイドバーの[アクティビティ](docs/usage.md#アクティビティ)では、Web・CLI・MCP のどこから何を変更したかを確認できます。

[MCP の `create_review`](docs/mcp.md#確認事項を追加して回答を読む) で質問を追加し、人が Web または [CLI の `review answer`](docs/cli.md#確認事項と回答) で回答します。回答は上書きできません。判断が変わったら、[回答履歴](docs/usage.md#確認事項と回答履歴)で「再確認を依頼」を押すと、元の回答を残して質問し直せます。

## 音声で操作する

マイクに「？」が付いていても押せます。接続を確認できると「？」が消え、録音が始まります。

入力欄からカーソルを外し、画面右下のマイクを押して、「未確認を見せて」「7 番のイシューの期限を金曜日に変更して」などと話します。**表示と検索はすぐに実行されます。** 更新や回答は、対象と内容を確認して「実行する」を押すと保存されます。

![イシューのステータスと期限を音声で指定し、保存前に確認する画面](docs/screenshots/commands.png)

本文やコメントは、入力欄の右下にあるマイクから音声入力できます。入力欄にカーソルを置くと、画面右下のマイクでも同じ欄に入力できます。話した内容が順に表示され、Enter または「確定」でまとめて挿入できます。音声入力では録音中から、音声操作では録音後に、Codex を通じて音声が端末外に送信されます。

[音声入力](docs/usage.md#音声入力)には、ChatGPT アカウントでの [Codex へのログイン](docs/setup.md#音声入力を使うには)と音声対応モデルが必要です。ChatGPT プランの利用枠を使います。

## コマンドライン

Web サーバーを起動せずに、ターミナルからイシューを作成・検索できます。次の例では、普段の作業とは別の `test` モードを使います。

```sh
kifu --mode test issue create --title '配色を確認する' --status todo
kifu --mode test issue list --query 'status:todo'
```

[CLI ガイド](docs/cli.md)では、イニシアチブやプロジェクトの作成、イシューの更新、コメント、保存ビューの使い方を紹介します。

## MCP 連携

MCP（Model Context Protocol）に対応したクライアントから、たとえば「『まってる』のイシューを、期限が近い順に教えて」と依頼できます。Web サーバーを起動しなくても使えます。

クライアントの接続方式に標準入出力（stdio）を選び、コマンドに `kifu`、引数に `--mode test mcp` を指定します。接続先のデータを変更できるため、まずは作業用データと分かれた `test` モードで試してください。[クライアントの設定例](docs/mcp.md#接続する)も参照してください。

## アーキテクチャ

Web・CLI・MCP はそれぞれ別の Docker コンテナで動き、**同じモードなら同じ SQLite ファイル**を読み書きします。たとえば、CLI でイシューを作成すると、ブラウザで同じモードの「すべてのイシュー」を再読み込みして確認できます。

```mermaid
flowchart TD
    browser["ブラウザ（Solid 2）"] -->|HTTP / JSON| web["Web サーバー"]
    terminal["ターミナル"] -->|コマンド引数| cli["CLI"]
    agent["AI アシスタント"] -->|標準入出力| mcp["MCP サーバー"]

    web --> services["Go の共通サービス<br/>項目・コメント・確認事項"]
    cli --> services
    mcp --> services
    services -->|Repository| storage["SQLite の読み書き"]
    storage --> db[("Mac 上の SQLite<br/>モードごとに保存")]
```

イシューの完了日時や親子関係のルールは、どの操作方法でも共通です。CLI と MCP は Web サーバーを起動せずに使えます。データの保存先は `~/.kifu/<モード名>/kifu.sqlite3` です。

[既定のモード](docs/setup.md#モードと保存先)は Homebrew 版が `production`、リポジトリ版が `development` です。どちらからでも `--mode` で同じモードを選べば同じデータを使えます。[開発環境](docs/development.md#開発環境を起動する)はリポジトリのルートで `bin/kifu --web` を実行すると起動します。

### Go のバックエンド

起動時に [main.go](backend/main.go) が SQLite を開き、[app.New](backend/internal/app/services.go) が各サービスに保存先を渡します。HTTP、CLI、MCP は、`app.Services` にまとめたサービスを呼び出します。点線は SQLite が実装するインターフェースを示します。

```mermaid
flowchart TD
    entry["transport<br/>HTTP・CLI・MCP"] --> services["app.Services"]
    services --> items["domain/item<br/>項目の検索・保存"]
    services --> board["domain/issue<br/>カード移動・Todo 更新"]
    services --> discussion["domain/comment<br/>domain/review<br/>コメント・確認事項"]
    items --> repo["各ドメインの Repository"]
    board --> repo
    discussion --> repo
    sqlite["persistence/sqlite<br/>SQL・トランザクション"] -.->|実装| repo
```

たとえば、かんばんでカードを移動すると、[HTTP ハンドラー](backend/internal/transport/http/json.go) が [issue.Service.Move](backend/internal/domain/issue/service.go) を呼びます。移動先の検証、並び順と完了日時の決定は Go のサービスが担当します。[SQLite の実装](backend/internal/persistence/sqlite/board.go) は、[Repository](backend/internal/domain/issue/repository.go) を通じて受け取った変更を一つのトランザクションで保存します。

### TypeScript と Solid のフロントエンド

[Go のページルート](backend/internal/transport/http/pages.go)が URL に応じた HTML と初期データを返します。イシューのモーダルで「最大化」を押すと、編集中の内容を引き継いで詳細ページ（例 `/issues/7`）に移ります。

[App.tsx](front/src/app/App.tsx) が指定された画面を組み立て、[workspace.ts](front/src/app/workspace.ts) が選択中のタブ、絞り込み条件、イシュー一覧、編集中の内容を Solid のシグナルで管理します。機能ごとの画面と CSS Modules は [features](front/src/features/)、共通の部品とスタイルは [design](front/src/design/) にあります。

```mermaid
sequenceDiagram
    participant B as Board.tsx
    participant W as workspace.ts
    participant C as api/client.ts
    participant G as Go の HTTP API
    B->>C: 移動先とカードの情報
    C->>G: POST /api/move
    G-->>C: 保存結果
    C-->>B: 移動成功
    B->>W: refresh()
    W->>C: 全項目と絞り込み後のイシューを取得
    C->>G: POST /api/list（並行で 2 回）
    G-->>C: 一覧データ
    C-->>W: 全項目とイシュー
    W-->>B: シグナルの更新で再描画
```

[Board.tsx](front/src/features/issues/Board.tsx) はドラッグ中の挿入位置を表示します。ドロップ時に [API クライアント](front/src/api/client.ts) へカードの ID、バージョン、移動先のステータス、挿入位置を渡します。保存が成功すると、現在の絞り込み条件で一覧を読み直します。

[完了ペース](front/src/features/dashboard/Pace.tsx)は、[Web Worker](front/src/features/dashboard/pace.worker.ts) で日付ごとの完了件数を集計し、棒や目盛りを含む SVG を 1 枚の画像として表示します。集計に時間がかかるとグラフの位置に読み込みマークが表示され、その間も別の期間を選べます。

### Go から TypeScript への型生成

```mermaid
flowchart LR
    routes["Go の JSONRoutes<br/>ルートと入出力型"] -->|cmd/openapi| spec["OpenAPI 3.1"]
    spec -->|openapi-typescript| types["generated/bindings.ts"]
    types -->|型チェック| client["api/client.ts<br/>openapi-fetch"]
```

JSON API を変更したら、[Go のルート定義](backend/internal/transport/http/json.go)と入出力型をもとに `npm --prefix front run bindings` で [bindings.ts](front/src/generated/bindings.ts) を再生成します。音声入力、自動リロード、デモの初期化、CLI、MCP は対象外です。[型の更新手順](docs/development.md#api-の型を更新する)も参照してください。

## ドキュメント

| ガイド | 主な内容 |
| --- | --- |
| [使い方](docs/usage.md) | [絞り込み](docs/usage.md#絞り込み)、保存したビュー、コメント、[同時編集](docs/usage.md#同時に編集したとき)、音声入力 |
| [起動と設定](docs/setup.md) | [モードと保存先](docs/setup.md#モードと保存先)、一覧の初期絞り込み、自動リロード、アップデート |
| [コマンドライン](docs/cli.md) | [操作一覧](docs/cli.md#操作一覧)、親子関係、Todo、検索と保存ビュー |
| [MCP 連携](docs/mcp.md) | クライアントの設定、[ツール一覧](docs/mcp.md#ツール一覧)、[既存の項目の更新](docs/mcp.md#既存の項目を更新する) |
| [開発ガイド](docs/development.md) | 構成、開発環境、[OpenAPI と型生成](docs/development.md#api-の型を更新する)、テスト、リリース |

## ライセンス

棋譜は [MIT ライセンス](LICENSE) で公開しています。
