# archlint

Go の標準ライブラリだけを使って、ソースコードと depguard の設定を検査します。棋譜のモジュール名、SQL を許可するパス、import の許可例と禁止例は [cmd/archlint](../../cmd/archlint/main.go) にまとめています。

## 4つの検査

| 対象 | 検査内容 |
| --- | --- |
| SQL の配置 | 許可したファイル以外で、SQL 文で始まる文字列を検出します。 |
| `//declscope:shared` | どの処理がなぜ宣言を共有するか、同じ行に理由が必要です。 |
| `//declscope:ignore` | ルール名の有無にかかわらず、同じ行に例外の理由が必要です。 |
| depguard の回帰 | 一時モジュールで実際の設定を使い、禁止した import を検出できるか、許可した import が通るかを照合します。 |

### ソースコードの検査

`CheckSource(root, allowSQL)` の引数は `fs.FS` と、ルートからの相対パスを受け取る `func(string) bool` です。戻り値は位置付きの指摘一覧と、ファイルの読み取りや構文解析に失敗したときのエラーです。隠しディレクトリ、`vendor`、`dist`、`node_modules` を除き、ビルド条件にかかわらず Go ファイルを読みます。

棋譜で SQL を許可するのは、各機能の `internal/*/store/`、`internal/persistence/sqlite/`、テスト、次の4ファイルです。

- `internal/app/demo.go` と `internal/app/demo_dates.go` でデモデータを準備します。
- `internal/app/services.go` で DB の更新を検知します。
- `internal/backup/backup.go` で DB のスナップショットを作ります。

Go の構文木から文字列リテラルとリテラル同士の連結を読み、SELECT、INSERT、UPDATE、DELETE、WITH、DDL、PRAGMA などの代表的な書き出しを調べます。コメントと構造体タグは対象外です。実行時に組み立てる SQL や外部ファイルの内容は追跡できません。SQL に似た自然文を検出することもあります。

宣言の理由は SQL を許可したファイルでも調べます。2つ目の `//` の後に日本語や英字などの文字を含めます。理由の妥当性はレビューで確認します。

```go
//declscope:shared // 一覧と件数の取得で同じ条件を使うため
//declscope:ignore boundary // 移行テストから旧形式の読込処理を呼ぶため
```

### import の回帰テスト

`CheckImports(command, module, config, cases)` には、信頼できる golangci-lint v2 の起動コマンドを引数の配列で渡します。続けてモジュール名、設定ファイルのバイト列、`[]ImportCase` を渡します。各ケースには固有の Go ファイル名、標準ライブラリか同じモジュール内の import パス、禁止する場合は `Denied: true` を指定します。

一時ディレクトリに設定をコピーし、ケースごとに import を1つだけ持つファイルを生成します。モジュール内の参照先には空のパッケージを用意します。golangci-lint の JSON 出力をファイルごとに照合し、想定外の診断やコマンドの失敗もエラーにします。対象は登録したケースです。依存の例外を変えるときは、許可例と、引き続き禁止したい近い例を一緒に更新してください。

## 単体で切り出す

リポジトリのルートから次の手順で独立したモジュールとしてテストできます。

```sh
dir=$(mktemp -d)
cp backend/internal/archlint/*.go backend/internal/archlint/README.md LICENSE "$dir/"
cd "$dir"
export GOWORK=off GOPROXY=off
go mod init example.org/archlint
go test ./...
```

単体テストは Go だけで動きます。別のプロジェクトで使うときはモジュール名を変更し、呼び出し側で SQL の許可条件と import のケースを定義します。`CheckImports` を実行する環境には golangci-lint v2 も必要です。棋譜では [lint.sh](../../lint.sh) が既存の固定バージョンを渡します。
