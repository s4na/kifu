# 開発ガイド

[README](../README.md) / 開発ガイド

**目次**

- [起動](#開発環境を起動する)
- [構成](#構成)
- [API の型](#api-の型を更新する)
- [テスト](#変更を確認する) · [ミューテーションテスト](#ミューテーションテストで見逃しを探す) · [TanStack Oracles](#tanstack-oracles-で操作の組み合わせを検証する)
- [デザイン](#デザインシステム)
- [対話型 UI](#対話型-ui)
- [音声入力](#音声入力の処理)
- [データベース](#データベースの変更)
- [依存関係の自動更新](#依存関係の自動更新)
- [リリース](#リリース)

## 開発環境を起動する

Mac で Docker を起動し、リポジトリを取得します。以降のコマンドはリポジトリのルートで実行します。

```sh
git clone https://github.com/s4na/kifu.git
cd kifu
bin/kifu --mode development --web
```

[Dockerfile](../Dockerfile) のベースイメージはタグと SHA-256 ダイジェストで固定しています。`bin/kifu` はビルド対象のファイルから SHA-256 を計算し、ローカルイメージの `kifu.source` ラベルと照合します。該当するイメージがなければ自動でビルドし、起動時は解決したイメージ ID を使います。

初回は Docker イメージのビルド時に Go のテストも実行されます。起動したら [開発環境](http://127.0.0.1:7411/) を開きます。Homebrew 版とリポジトリ版では[既定のモードとデータの保存先](setup.md#モードと保存先)が異なります。

サンプルデータで試すには `bin/kifu --mode demo --web` を実行します。デモ環境では[自動リロード](setup.md#自動リロード)でもデータが初期化されます。

## 構成

Web、CLI、MCP は別々のコンテナで動きます。[Go の共通サービス](../backend/internal/app/)を呼び出し、同じモードの SQLite ファイルを読み書きします。

```mermaid
flowchart TD
    ui["ブラウザ（Solid 2）"] -->|HTTP / JSON| web["Web サーバー"]
    agent["AI クライアント"] -->|標準入出力| mcp["MCP サーバー"]
    shell["ターミナル"] --> cli["CLI"]
    web --> logic["共通の処理（Go）"]
    mcp --> logic
    cli --> logic
    logic --> db[("環境別の SQLite")]
```

| 変更したい箇所 | コードの入口 |
| --- | --- |
| 画面の状態、選択中のビュー | [front/src/app](../front/src/app/) |
| 機能ごとの画面と CSS Modules | [front/src/features](../front/src/features/) |
| API 通信と生成済みの型 | [API クライアント](../front/src/api/) と [生成済みの型](../front/src/generated/) |
| 起動、設定、SQLite 接続 | [backend/main.go](../backend/main.go) |
| リクエストの受付 | [HTTP](../backend/internal/transport/http/)、[CLI](../backend/internal/transport/cli/)、[MCP](../backend/internal/transport/mcp/) |
| 項目の保存、検索、アーカイブ、かんばん | [item](../backend/internal/item/) |
| コメント、確認事項、通知 | [comment](../backend/internal/comment/)、[review](../backend/internal/review/)、[notification](../backend/internal/notification/) |
| カレンダー管理、繰り返し日程の計算 | [calendar](../backend/internal/calendar/)、[recurrence](../backend/internal/recurrence/) |
| SQLite 接続、マイグレーション | [persistence/sqlite](../backend/internal/persistence/sqlite/) |
| サービスの組み立て、デモデータ | [app](../backend/internal/app/) |

### 機能ごとの依存関係

バックエンドは機能と操作ごとにコードをまとめる Vertical Slice Architecture を採用しています。各機能の中では、クリーンアーキテクチャの依存ルールに従って、ユースケースが必要とする操作をインターフェースで定義します。SQLite を使う実装は同じ機能の `store/` に置き、[app](../backend/internal/app/services.go) でサービスに渡します。

たとえば、かんばんのカードを移動するときは次の順に処理します。

1. HTTP、CLI、MCP から [item.Service.Move](../backend/internal/item/move.go) を呼び出します。移動先のステータスや ID をここで検証します。
2. サービスは [item.MoveStore](../backend/internal/item/move.go) を通じて移動を依頼します。
3. [item/store/move.go](../backend/internal/item/store/move.go) がトランザクション内で現在の状態を読み、[issue.State.CompletionTime](../backend/internal/issue/model.go) で完了日時を判定して、並び順と一緒に保存します。

[item.Stores](../backend/internal/item/service.go) は一覧、画面の検索、編集、カード移動、並べ替え、作業時間の6つのインターフェースをまとめます。各インターフェースは操作を実装するファイルに置きます。たとえば、[移動の単体テスト](../backend/internal/item/move_test.go)では `Move` だけを実装します。

DB に保存された値に基づく業務判断も機能側に置きます。[item.PrepareSave](../backend/internal/item/save.go) は親子関係の循環や担当者を検証し、完了日時を決めます。検証に必要な親とイシューの状態は、[保存処理](../backend/internal/item/store/save.go)が書き込みと同じトランザクションから読み取ります。

複数の機能をまたぐ書き込みを一括で取り消せるようにするには、同じトランザクションを渡します。[コメントの追加](../backend/internal/comment/store/add.go)では、[通知](../backend/internal/notification/store/send.go)と[操作履歴](../backend/internal/activity/store/record.go)も一緒に保存します。

### Go の依存関係とファイル間の参照を検査する

フロントエンドをビルドして `backend/dist` を生成した後、リポジトリのルートで `sh backend/lint.sh` を実行します。CI も同じスクリプトを使います。[検査ツール用の Go モジュール](../backend/tools/go.mod)で clean-go、golangci-lint、declscope のバージョンを固定します。Dependabot は毎日更新を確認し、通常の更新には7日の待機期間を設けます。検査ツールの実行には Go 1.27.4 以上が必要です。Go 1.26 でツールチェーンの自動選択が有効な場合、Go が必要なバージョンを取得します。

- [clean-go](https://github.com/s4na/clean-go) で、業務処理から HTTP や SQLite への間接的な依存も検査します。機能側で必要な操作だけをインターフェースにまとめ、具体的なストアは `app` で組み立てます。一般的な lint は棋譜の設定で実行するため、clean-go の `generalLint` と `googleStyle` は無効にしています。
- [depguard の設定](../backend/.golangci.yml)で、本番コードの直接の import を検査します。機能のサブパッケージも再帰的に検査し、ユースケースから SQLite や HTTP への依存、HTTP・CLI・MCP から各機能の SQLite 実装への依存を禁止します。結合テストでは実際の DB を使えるようにしています。
- デモ用の `demo/store` は初期データ作成時に項目・コメント・確認事項のストアを呼び出します。通常の機能で別の機能の `store` を直接使えるのは、同じトランザクションで扱う次の組み合わせです。項目は操作履歴・通知・カレンダー、コメントと確認事項は操作履歴・通知、スプリントは操作履歴を参照できます。新しい機能を足すときは、必要な依存だけを設定に追加します。
- `interfacebloat` はメソッドが7個以上のインターフェースを検出します。利用する操作ごとに分割できるか確認してください。
- [forbidigo](https://github.com/ashanbrown/forbidigo) で、ドメインのコードが現在時刻や乱数を直接取得するのを防ぎます。対象は `issue`、`initiative`、`project`、`recurrence`、`fractional`、`concurrency` と各機能の `domain/` 配下です。たとえば `time.Now()` は呼び出し側で実行して、時刻を引数で渡します。コメント、通知、確認事項のサービスにも時計を注入しています。テストファイルと、明示的に作った乱数生成器のメソッドは対象外です。
- [declscope](https://github.com/mpyw/declscope) でファイルをまたぐ非公開の宣言への参照を検査します。一つの処理を複数ファイルに分ける場合は、[繰り返しルールの例](../backend/internal/recurrence/rule.go)のように `//declscope:namespace` で共有範囲を限定できます。テストだけで別の名前空間から参照する場合は、理由を添えて `//declscope:shared(test)` を使います。パッケージ内で広く共有する宣言には `//declscope:shared` を付けます。
- `declscope shrink` で、`internal/` の公開宣言にパッケージ外からの参照があるかを調べます。非公開にする前に、ビルド条件で除外されたファイルや JSON などのシリアライズで使っていないか確認してください。

### 設計ルールの回帰を防ぐ

新しい機能を追加するときは [clean-go の設定](../backend/.clean-go.json) を次の順で更新します。設定の生成作業はありません。

1. `layers` で所属を指定します。たとえば `internal/item` は `exactDirs` に登録し、配下の `internal/item/store` は別の層の `dirs` に登録します。
2. `source.packages` に `internal/` からの相対パスを登録し、本番コードが直接参照する内部パッケージだけを列挙します。参照先がなければ `[]` にします。ビルド条件で除外されるファイルも検査し、未登録のパッケージや不要になった許可を報告します。
3. [許可例と禁止例](../backend/tools/policy_test.go) を更新し、`sh backend/lint.sh` で実際のツールが期待どおりに判定するか確認します。

本番コードの SQL は各機能の `store` と `internal/persistence/sqlite` に置きます。`internal/backup/backup.go` の例外は、SQL がなくなった時点で削除します。

`//declscope:shared`、`//declscope:shared(test)`、`//declscope:ignore` には `//declscope:shared // 一覧と件数の取得で同じ条件を使うため` のように理由を添えてください。clean-go がテストファイルも含めて理由の有無を検査します。

[取り消しの判断](../backend/internal/item/undo.go) は変更前の値と時刻を受け取り、復元後の状態を返します。[ストア](../backend/internal/item/store/undo.go) は最新版の照合と復元結果の書き込みを同じトランザクションで行います。

golangci-lint に同梱された次の検査も使います。

- `staticcheck` の SA 系と S1 系、`errcheck`、`unused`、`ineffassign` で、バグの原因になる処理や未使用のコードを調べます。終了時に defer で行う Close、CloseNow、Rollback、ファイル削除はエラー検査の対象外です。
- `gochecknoglobals` と `gochecknoinits` でグローバル変数と init 関数を検出します。`nolintlint` で抑制する検査名と理由の記載を求めます。
- `gocognit` は認知的複雑度が30を超えた関数を報告します。導入時に30を超えた関数だけ、パス、関数名、スコアを指定して除外しています。関数を整理して30以下になったら該当の除外設定も削除してください。

## API の型を更新する

Solid から呼ぶ JSON API は、Go の [JSONRoutes](../backend/internal/transport/http/json.go) でルートと入出力型を管理します。ルートや構造体を変更したら次のコマンドを実行し、生成された [bindings.ts](../front/src/generated/bindings.ts) もコミットしてください。

```sh
npm --prefix front ci
npm --prefix front run bindings
npm --prefix front run typecheck
```

[Go の生成コマンド](../backend/cmd/openapi/main.go)で OpenAPI 3.1 の仕様が出力され、`openapi-typescript` で型が生成されます。Solid では `openapi-fetch` を通じて、URL と HTTP メソッドに対応する型が使われます。チャット、音声入力、再読み込み、デモの初期化、CLI、MCP は生成対象外です。

画面の型チェックには TypeScript 7 を使います。型生成用の TypeScript は [front/bindings](../front/bindings/package.json) で直接指定せず、npm が `openapi-typescript` の peerDependencies に従って TypeScript 5 をインストールします。

### Swagger UI で仕様を確認する

次のコマンドで [Swagger UI](http://127.0.0.1:8081/) を起動します。API の実行と外部サービスによる検証は無効にしています。

```sh
npm --prefix front run openapi
docker run --rm -p 127.0.0.1:8081:8080 \
  -v "$PWD/front/bindings/openapi.json:/spec/openapi.json:ro" \
  -e SWAGGER_JSON=/spec/openapi.json -e VALIDATOR_URL=none \
  -e SUPPORTED_SUBMIT_METHODS='[]' docker.swagger.io/swaggerapi/swagger-ui
```

`/api/save` の入力例で新規作成と更新を切り替えられます。新規作成では `id` と `version` を省略し、更新では取得した両方の値を渡します。既存の項目に対する `/api/save`、`/api/update`、`/api/move`、`/api/check` では、版番号がないか古いと HTTP 409 が返されます。コメント、アーカイブ、復元には版番号は不要です。

初期 HTML と `/api/browse` では、リスト（`mode: list`）と、かんばんの各列（`mode: kanban` と `status`）に同じ取得処理が使われます。絞り込みと並べ替えの後、`offset` から `limit` 件までの概要が返されます。`next` は次の行の ID です。続きがなければ省略されます。次のリクエストでは、同じ条件で取得した件数を `offset` に指定します。先頭の ID が前回の `next` と異なると、表示済みの範囲が再取得されます。

ページ外の親や本文中の参照には `/api/lookup` で ID とタイトルなどを取得します。モーダルを開くときは `/api/list` に ID と `archived:all` を指定して、本文と関連 URL を含む 1 件を取得します。

一覧と音声操作から項目を変更する場合は、`/api/update` に ID、版番号、変更する項目だけを渡します。省略した項目の値は保持されます。本文の削除には `body: ""`、タグの全解除には `tags: []` を指定します。

確認事項の作成には `/api/review`、一覧の取得には `/api/reviews`、回答には `/api/review/answer` を使います。サイドバー用の `/api/reviews/counts` では資料を読み込まず、イシュー別の未確認件数だけを取得します。回答は未回答の行にだけ書き込まれ、同じ質問への 2 回目の回答には HTTP 409 が返されます。

## 変更を確認する

ローカルで [CI](../.github/workflows/ci.yml) と同じ検査を実行するには、Node.js 24、npm、[go.mod](../backend/go.mod) に対応する Go、C コンパイラ、Python 3 が必要です。Go のバイナリには画面が埋め込まれるため、先にフロントエンドをビルドします。

```sh
bash -n bin/kifu
python3 -B -m unittest discover -s tests
npm --prefix front ci
npm --prefix front run lint
npm --prefix front run fmt:check
npm --prefix front run bindings
git diff --exit-code -- front/src/generated/bindings.ts
npm --prefix front run typecheck
npm --prefix front test
npm --prefix front run build
gofmt -l backend
go -C backend vet ./...
go -C backend test ./...
```

`lint` には Oxlint、`fmt:check` には Oxfmt を使います。整形するには `npm --prefix front run fmt` を実行します。型を変更した場合は、再生成後の差分を確認してステージに追加し、もう一度生成して差分が出ないか確認します。`gofmt -l backend` の出力は空なら正常です。

画面を変更したら、[開発ルール](../AGENTS.md)に従い、架空のデータで該当する画面を撮影して、画像と説明を一緒に更新してください。

### アイコンの検索カタログ

[生成スクリプト](../front/icons.mjs) がインストール済みの Lucide から Web と MCP 共通のカタログを作ります。通常のビルド、デモのビルド、フロントエンドのテスト、型検査、OpenAPI の生成時に自動で更新します。生成先の `backend/internal/icons/dist/` は Git の管理対象外です。Go のテストだけを先に実行する場合は、フロントエンドの依存をインストールして `node front/icons.mjs` を実行してください。

### 依存ライブラリの契約テスト

ライブラリの更新で棋譜の動作が変わったとき、マージ前に検出するためのテストです。[追加時のルール](../AGENTS.md#依存ライブラリの契約テスト) に従って、機能を利用する側から結果を確認します。

リポジトリのルートで以下を実行します。Chrome は新しい一時プロファイルで起動します。macOS の標準のインストール先と Linux の `google-chrome` 以外を使う場合は `CHROME_BIN` に実行ファイルを指定してください。

```sh
ONNXRUNTIME_NODE_INSTALL=skip npm --prefix front ci
npm --prefix front run build
npm --prefix front test
go -C backend test ./...
npm --prefix front run test:contracts
```

- `frontend` ジョブでは、アイコンと検索候補の一致や共同編集の同期などを確認します。
- `backend` ジョブでは、Go のテストで設定ファイル、SQLite の移行とロールバック、MCP のツール定義と呼び出しを検査します。
- 同じ `backend` ジョブは `test:contracts` を次の 2 ステップに分けて実行します。
  - `test:oracles` でデモをビルドし、 [sql.js と Go WASM の互換性](../front/demo/check.mjs) を検査します。同じビルドで [Oracles](#tanstack-oracles-で操作の組み合わせを検証する) を実行します。
  - `test:browser` で [デモの編集画面](../front/tests/browser/editor.js) を開き、Markdown、画像とリンクの扱い、Mermaid の隔離と描画、保存後の再読み込みを確認します。かんばんと一覧は画面幅 320px、768px、1280px で表示し、ページの横はみ出しや担当者名の見切れがあれば失敗します。かんばん内の横スクロールは許容します。公開処理は実行しません。

両ジョブの成功は Dependabot の自動マージ条件です。ブラウザが起動しない場合や、時間内にテスト結果を受け取れない場合も失敗します。描画待ちは 15 秒で打ち切り、検査全体が 60 秒を超えた場合は最後に確認した工程をエラーに表示します。

### ミューテーションテストで見逃しを探す

[mizchi/mutator](https://github.com/mizchi/mutator) で条件の反転や境界値の変更などを加え、どのテストが失敗するかを調べます。[CI](../.github/workflows/mutation.yml) は PR の差分を検査します。毎週月曜の 4:17（日本時間）と Actions の「Mutation testing」を手動で実行したときは、件数の上限を設けず全体を検査します。Dependabot の自動マージは PR の検査終了まで待ちます。

| 対象 | PR で検査する範囲 | Actions の成果物 |
| --- | --- | --- |
| フロント | `front/src` の JS・TS・TSX などの変更と、変更したテストが通るコード。生成した型は除く | `mutation-frontend`（HTML・JSON） |
| Go | `backend` の変更した関数。テスト、モジュール設定、SQL などの変更では全体 | `mutation-go-mutator`（JSON） |
| Python | `bin/*.py` の変更した関数。テストや `pyproject.toml` の変更では全体 | `mutation-py-mutator`（JSON） |

未検出（`Survived`、`MissedMutant`）と時間切れ（`Timeout`）はレポートに残します。未検出の箇所では、変更前後で利用者に見える結果が変わる入力を探してテストに追加します。`NoCoverage` は変異を実行するテストがない箇所です。差分外の `Pending` と区別してください。変異を加える前のテストやツールの実行に失敗すると、CI も失敗します。

#### フロント

Node.js 24 で依存関係をインストールした後、リポジトリのルートで実行します。

```sh
npm --prefix front run test:mutation -- --since origin/main --scope scope
npm --prefix front run test:mutation -- --kill-matrix
```

1 行目は差分、2 行目は全件です。通常の変異に加え、配列の要素やオブジェクトのプロパティを1つずつ削除する変異も有効にしています。`--kill-matrix` を付けると、それぞれの変異を検出したテストがすべて記録されます。結果は `front/.mutator/report/` に出力されます。個別に調べるときは `--include src/features/issues/sort.ts`、編集しながら繰り返すときは `--watch` を使います。

[Vitest](../front/tests/vitest.config.ts) で単体テストと完了ペースの Oracles を実行します。Go WASM の Oracles と独自の Chrome テストは通常の CI で別に実行されます。ブラウザだけで動くコードには、そのテストの結果は反映されません。

#### Go と Python

実験版のアダプターは Rust でビルドします。Linux で rustup、Go、C コンパイラ、Python 3.13 を用意します。Python 版は `fork` を使います。次の例ではツールを作業用ディレクトリに入れます。

```sh
tools=$(mktemp -d)
git clone --depth 1 --branch v0.5.15 https://github.com/mizchi/mutator.git "$tools/mutator"
(cd "$tools/mutator" && cargo build --release --locked --bin go-mutator --bin py-mutator)
export PATH="$tools/mutator/target/release:$tools:$PATH"

# Go。埋め込みファイルを生成し、パッケージのパスごとにテストをビルドする
npm --prefix front run build
GOBIN="$tools" GOTOOLCHAIN=auto go install github.com/go-gremlins/gremlins/cmd/gremlins@v0.10.0
(cd backend && go-mutator --all --runner gremlins --switch --test-selection --timeout 10 -j 4 --json) > "$tools/go.json"

# Python
python3.13 -m venv "$tools/venv"
. "$tools/venv/bin/activate"
python3 -m pip install mutmut==3.10.0 pytest==9.2.0
py-mutator --all -j 4 --json > "$tools/python.json"
```

`--all` を `--since origin/main` に変えると差分を検査できます。Python の CI では `front/tests` の変更を含めないよう、`bin`、`tests`、`pyproject.toml` の Git 差分だけを `--diff` で渡します。対象の一覧だけを見るには `--list` を追加します。終了コード 2 は未検出、3 は時間切れを含む結果です。いずれも JSON で詳細を確認できます。

### TanStack Oracles で操作の組み合わせを検証する

[テスト](../front/tests/oracles/)では、生成した入力から期待値を計算し、実際の処理結果と照合します。たとえば、1月分を完了して2月分のタイトルを変えた後、1月分の完了を取り消してやり直します。2月分が重複していないか、変更したタイトルが残っているかを確認します。

- 繰り返し、取り消し、古い版での更新、かんばん、親子関係、絞り込み、作業時間は、デモ用の Go WASM から共通の JSON API を呼びます。操作列ごとに空の SQLite をメモリ上に作り、終了時に破棄します。実際のネットワーク通信や複数スレッドの同時実行は含みません。
- 完了ペースは画面で使う TypeScript 関数を直接呼びます。現地の日付で集計するため、日付のずれを調べるときは失敗した環境とタイムゾーンを合わせてください。

依存関係をインストールした後、リポジトリのルートで実行します。デモは自動でビルドされ、Chrome は必要ありません。

```sh
npm --prefix front run test:oracles
ORACLE_RUNS_MULTIPLIER=3 npm --prefix front run test:oracles -- recurrence
```

固定の境界例に加え、固定シードと毎回新しいシードで操作列を生成します。8領域それぞれで、必須の操作を含む手順をシードごとに5件ずつ作ります。例えば繰り返しでは、次回分の編集、元の完了の取り消し、再完了を順に実行します。日付や完了方法は手順ごとに変わります。

CI ログの `reach` は、各条件を満たした操作列の件数です。必須の手順が1件でも指定の条件を満たさなければテストは失敗します。これとは別に、操作の組み合わせを自由に生成した結果が `generated reach` に出ます。こちらの件数は0になる場合もあります。

各ルールで、観測結果に意図的な誤りを混ぜたときに検出できるかも検査します。失敗したら `front` に移動し、ログの `Replay:` または `Rerun:` の後に表示されたコマンドを実行してください。Go の変更後は再実行の前に `npm run build:demo` で WASM を更新します。

ルールを追加するときは、`law` に仕様の根拠と対象外の条件を書きます。`model` は本番の処理を使わずに期待値を計算し、`driver` は途中の状態も記録します。[`histories`](../front/tests/oracles/history.ts) の第3引数で、必須の条件を `enters` に列挙し、その条件を満たす手順を `build` で作ります。`reached` では入力や観測結果、期待値から、どの条件を満たしたかを判定してください。見つかった不具合の再現手順は固定例に残してください。

完了ペースの実装を一時的に変えて検出できない誤りを探すには、ルートで `npm --prefix front run test:oracles:gaps` を実行します。この追加調査は CI の対象外です。終了コードが 0 でも未検出の変更が残ることがあります。ログ末尾の `summary.md` で結果を確認してください。

## デザインシステム

棋譜の起動中に `/design`（[本番](http://127.0.0.1:7410/design)・[開発](http://127.0.0.1:7411/design)・[デモ](http://127.0.0.1:7413/design)）を開くと、アプリと同じ部品を操作できます。イシューの4種類のビュー、ステータス選択、担当者と工数、共有範囲、営業日カレンダー、チャットの開閉を架空のデータで試せます。新しい表示や操作を追加したら、[デザインシステム](../front/src/design/catalog.tsx)にも同じ部品を使った例を追加してください。

![デザインシステムで配色、文字、余白、共通部品を確認する画面](screenshots/design.png)

- [配色と寸法](../front/src/design/tokens.css)は白黒を基本とし、進行中・待機・完了の区別や、フォーカスとエラーの表示に色を使います。本文は 14px、補足は 12px、見出しは 21px、余白の基本単位は 4px です。
- [部品](../front/src/design/ui.tsx)と[共通スタイル](../front/src/design/components.module.css)を画面間で共有します。共通変数と[基本スタイル](../front/src/design/base.css)だけを全体に適用します。アイコンと外観は棋譜で定義し、タブなどの操作には [UI SDK](https://ui-sdk.dev/) を使います。

## 対話型 UI

[チャット](usage.md#チャット)と確認資料の `format: "ui"` では、同じ[対話型 UI ライブラリ](../front/src/interactive/)を使います。ほかのアプリで使うには、フロントエンドの依存関係をインストールした後、リポジトリのルートで `npm --prefix front run pack:interactive` を実行します。`front/dist/` に JavaScript、型定義、CSS を含むパッケージが生成されます。

確認資料の `body` は次のように、1 行につき 1 つの JSON オブジェクトを並べた文字列です。上限は 64 部品、合計 64 KiB です。

```jsonl
{"type":"choice","id":"plan","label":"公開方法","options":["一括","段階的"]}
{"type":"text","text":"小さな範囲から始めます。","when":["plan","段階的"]}
{"type":"slider","id":"people","label":"人数","min":1,"max":10,"value":3}
{"type":"metric","label":"合計工数","source":"people","factor":6,"unit":"時間"}
```

この例では、確認事項の `kind` が `choice` で、`options` が `["一括","段階的"]` なら、資料で選んだ値が回答の下書きに反映されます。確定には既存の回答操作が必要です。試算用の値は保存されません。評価と重みを変えられる比較表（`matrix`）、確認項目（`checklist`）、差分（`diff`）の[実装例](../front/src/interactive/README.md#複数の案を比較する)もあります。部品の指定方法は[モデルへの指示と例](../front/src/interactive/protocol.txt)を参照してください。

`POST /api/chat` では、音声入力と同じ Mac 上のプロセスで Codex の一時セッションが作成されます。応答は改行区切りの JSON で、各 `delta` に生成中の文字列が入り、最後に `done` または `error` が届きます。ブラウザでは部品の 1 行分が揃うたびに検証され、前の部品を残して末尾に追加されます。入力値は回答ごとに部品の ID で管理されます。生成されたコードや HTML は実行されません。

## 音声入力の処理

クラウド版のブラウザでの文字起こしには、[OpenAI Whisper Tiny](https://huggingface.co/openai/whisper-tiny) を [ONNX Community が量子化したモデル](https://huggingface.co/onnx-community/whisper-tiny) を使います。利用者がオンにしたときだけ専用の Web Worker が起動し、16 kHz の音声を処理します。録音をキャンセルするか、文字起こしが終わると Worker は終了します。

Codex での[音声入力](usage.md#音声入力)では録音ごとに Mac 上の [bin/voice.py](../bin/voice.py) で一時セッションが作成され、[Codex App Server](https://developers.openai.com/codex/app-server) に音声が送信されます。音声を扱うコンテナではログの保存が無効です。認証ファイルは Docker に渡されません。

入力欄の `POST /api/voice` は文字起こしだけを返します。音声操作用のマイクで使う `POST /api/voice?mode=command` では、[操作の選び方](../front/src/features/voice/skill/SKILL.md)、[関数名と引数](../front/src/features/voice/skill/functions.json)、当日の日付が Codex に渡されます。関数の定義は出力形式の指定と、Mac 側・ブラウザ側の検証で共用します。

Codex からは文字起こしと、棋譜の命令を実行順に並べた JSON 配列 `program` が返されます。ブラウザでは[命令の検証](../front/src/features/voice/call.ts)と[対象の特定](../front/src/features/voice/commands.ts)を全件分済ませてから、変更前後の値と実行コードが表示されます。定義にない命令、入れ子の命令列、ループは指定できません。引数の文字列が JavaScript として実行されることもありません。

`create_item` と `update_item` の `parent` には、先に並べた作成命令の番号を `$1` のように指定できます。[親子関係の検証](../front/src/features/voice/hierarchy.ts)では、既存項目の移動がある場合に一覧の未読込分を含む概要が取得され、各操作の時点で循環がないか確認されます。新規作成だけなら、足りない親の情報のみ取得されます。既存項目と紐づく場合、許可後の最初の保存前に構成が再確認され、表示した内容と異なる場合は処理が中止されます。

単独の表示と検索はすぐに実行されます。変更は「許可して実行」を押すと順に保存されます。既存項目には確認時の ID、新しく作成する親には保存結果の ID が使われます。項目の更新や TODO の変更では、確認時の版番号を使います。同じ項目を続けて更新するときは、直前の保存で返された版番号を使います。各 API で個別に保存されるため、途中で失敗した場合に保存済みの変更は取り消されません。自動で再試行されることもありません。

ブラウザから任意の RPC は指定できません。どちらのセッションでも、利用者の MCP 設定やプロジェクトは読み込まれず、ツール実行要求は拒否されます。macOS のサンドボックスで子プロセスの起動と一時領域外への書き込みが制限されます。サンドボックスを起動できない場合は Codex での音声入力が中止されます。

## データベースの変更

Web、CLI、MCP の起動時に、選択したモードの SQLite に対して[未適用の SQL](../backend/internal/persistence/sqlite/migrations/) が番号順に実行されます。適用した番号と日時は `schema_migrations` に記録されます。旧版の `user_version = 1` は初期スキーマを適用済みとして扱います。

変更するには、`007_add_example.sql` のように次の連番で始まるファイルを追加します。適用済みのファイルに修正が必要な場合も新しいファイルに書いてください。未適用の変更は 1 つのトランザクションで処理されるため、SQL にトランザクション制御を含めないでください。失敗すると、その起動での変更はすべて取り消され、起動が中止されます。

## 依存関係の自動更新

[リポジトリの設定](https://github.com/s4na/kifu/settings/security_analysis)で Dependabot alerts と Dependabot security updates を有効にしています。対象の依存関係にアラートが出ると、Dependabot が修正版に更新できる場合にセキュリティ更新 PR を作成します。npm と Go Modules はそれぞれ同時に更新できる修正をまとめます。通常のバージョン更新はこのグループに含めません。

設定ファイルだけではアラートとセキュリティ更新は有効になりません。PR が作られない場合は、[アラート一覧](https://github.com/s4na/kifu/security/dependabot)で修正版の有無や更新を妨げる依存関係を確認してください。

[Dependabot](../.github/dependabot.yml) で依存関係が毎日チェックされます。npm と Go Modules は公開から 7 日後、GitHub Actions と Docker は公開から 1 日後に更新対象になります。セキュリティ更新には待機期間がありません。[front/.npmrc](../front/.npmrc) でも `min-release-age=7` を指定しています。Go の待機設定は手動の `go get` には適用されません。

npm の通常更新では、Dependabot が直接依存の更新 PR を作成します。[GitHub の対応表](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#allow)によると、npm の間接依存だけを対象とする通常更新はサポートされていません。間接依存に脆弱性がある場合は、Dependabot が修正版に更新できればセキュリティ更新 PR を作成します。

間接依存だけを手動で更新する場合は、`front` で `npm ci` の後に `npm outdated --all` を実行します。直接依存とワークスペースの宣言を確認し、現在のバージョンと Wanted が異なる間接依存を選びます。`npm update --package-lock-only --ignore-scripts --no-save -- パッケージ名` で更新し、直接依存のバージョンが変わっていないことを確認してから、再度 `npm ci` を実行して契約テストを通してください。

[CI](../.github/workflows/ci.yml) では、フロントエンド、バックエンド、起動スクリプト、ワークフローと Dependabot 設定（zizmor）の 4 つの検査が並列に実行されます。すべて成功すると、このリポジトリから `main` に向けた Dependabot の通常の PR は、検査したコミットに限って自動で squash マージされます。メジャー更新も対象です。マージ後に `main` の CI が明示的に起動されます。

## リリース

[VERSION](../VERSION) は `MAJOR.MINOR.PATCH` 形式です。互換性が失われる変更ではメジャー、機能追加ではマイナー、修正ではパッチの番号を上げます。手元の版は `bin/kifu --version` で確認できます。

`main` への push や PR のマージ後に CI が成功すると、[リリース処理](../.github/release.py)でパッチ番号が上がり、Homebrew Formula と Git タグがまとめて更新されます。連続した push では最新の `main` が対象です。

自動更新の push では CI が起動しないため、リリース後に `main` で検査だけが実行されます。これで、更新後のコミットにも検査結果が表示されます。

機能追加などで `VERSION` を公開済みの番号より大きくしておくと、その番号が使われます。手動で番号を上げるときは、GitHub Actions の CI で「Run workflow」から `main` と `minor` などを選びます。検査だけを実行するには `none` を選びます。

## 待機中の Codex に回答を返す

作業中のスレッドでは [CLI](cli.md#実行指示付きの確認事項) または [MCP](mcp.md#確認事項を追加して回答を読む) から回答を待ちます。すでにターンを終えた場合、同じ [Codex App Server](https://developers.openai.com/codex/app-server/) に Unix ソケットで接続できれば、Mac 側の [review-relay](../backend/cmd/review-relay/) で次のターンを開始できます。ホストに Go が必要です。ソケットは Docker に渡しません。

最初の端末でサーバーを起動し、表示されたパスをほかの端末でも使います。

```sh
sock="$(mktemp -d)/codex.sock"
echo "$sock"
codex app-server --listen "unix://$sock"
```

別の端末で `sock` に表示されたパスを設定し、`codex --remote "unix://$sock"` で接続します。検証用スレッドで [実行指示付きの質問](cli.md#実行指示付きの確認事項) を test モードに登録し、待機コマンドを実行せず応答を終えます。接続を保ち、さらに別の端末で同じパス、元のスレッド ID、作成時の待機キーを指定します。

```sh
kifu --mode test review relay --socket "$sock" --thread "$thread_id" "$key"
```

開始時と送信直前に `thread/read` で待機状態と作業ディレクトリを確認し、`turn/start` にスレッド ID と依頼文を渡します。作業場所は上書きしません。確認は送信と同時にはできないため、待機中は別の作業に使わないでください。表示されたターン ID は受理の記録です。結果は元のスレッドで確認します。別のサーバーから見て `notLoaded` の Desktop スレッドには送れません。

説明の依頼を送るとコマンドが終了します。説明後に同じキーで再度待機してください。棋譜からの取得は一度だけです。取得後に接続が切れたり、送信先の状態が変わったりしても自動再送しません。スレッドと棋譜の履歴を照合してください。
