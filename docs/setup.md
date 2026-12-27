# 起動と設定

[README](../README.md) / 起動と設定

**目次**

- [起動と停止](#起動と停止)
- [モードと保存先](#モードと保存先)
- [ステータス別のフック](#ステータス別のフック)
- [バックアップと復元](#バックアップと復元)
- [設定ファイル](#設定ファイル)
- [ログイン設定](#ログイン設定)
- [本文の共同編集](#本文の共同編集)
- [担当者を登録する](#担当者を登録する)
- [確認事項の参照先を追加する](#確認事項の参照先を追加する)
- [自動リロード](#自動リロード)
- [アップデート](#アップデート)
- [困ったとき](#困ったとき)

## 起動と停止

[Homebrew でインストール](../README.md#クイックスタート)したら、Mac のホームディレクトリをマウントできるローカルの Docker 環境を起動します。

| コマンド | 動作 |
| --- | --- |
| `kifu --web` | ローカルにイメージがなければ自動でビルドし、サーバーを起動して Chrome で開きます。Chrome が使えない場合は既定のブラウザで開きます。 |
| `kifu` または `kifu serve` | ブラウザを開かずにサーバーを起動します。 |
| `kifu build` | 起動に必要な Docker イメージを事前にビルドします。 |
| `kifu --help` | [CLI の操作一覧](cli.md#操作一覧)を表示します。 |
| `kifu --version` | インストール済みのバージョンを表示します。 |

同じモードの Web サーバーは 1 つだけ起動してください。起動済みなら `--web` でその画面を開けます。停止するには、最初に起動したターミナルで Ctrl+C を押します。[MCP](mcp.md) は Web と同時に使えます。

## モードと保存先

モードごとに SQLite のファイルが分かれています。`production` 以外では、画面左上の「棋譜」の下にモード名が表示されます。

| モード | 起動例 | ポート |
| --- | --- | --- |
| production | `kifu --mode prd --web` | [7410](http://127.0.0.1:7410/) |
| development | `kifu --mode dev --web` | [7411](http://127.0.0.1:7411/) |
| test | `kifu --mode test --web` | [7412](http://127.0.0.1:7412/) |
| demo | `kifu --mode demo --web` | [7413](http://127.0.0.1:7413/) |
| personal | `kifu --mode personal --web` | [7414](http://127.0.0.1:7414/) |

**自分のタスクだけを管理するには `personal` を選びます。** ログインやチームの設定は不要です。`~/kifu.yaml` からはホスト側で `personal.hooks` だけが使われ、共有名簿は読み込まれません。チームのサーバーと同時に起動できます。個人モードはローカルでログインなしで開けるため、ほかの利用者が同じ端末を操作できる場合は注意してください。

保存先は `~/.kifu/<モード名>/kifu.sqlite3` です。たとえば `production` なら `~/.kifu/production/kifu.sqlite3` に保存されます。

イシューの画像は「保存」を押すと `~/.kifu/<モード名>/images/issues/<UUID>.<拡張子>` に保存されます。バックアップにはデータベースと画像の両方を含めてください。本文から画像を削除した場合や、画像の送信後に本文の保存が失敗した場合も、保存済みのファイルは自動削除されません。

`--mode`、環境変数 `KIFU_ENV`、起動方法の既定値の順に優先されます。Homebrew 版の既定値は `production`、リポジトリの `bin/kifu` は `development` です。`prd` と `dev` はそれぞれの短縮名です。起動方法が違っても、同じモードなら同じデータを使います。

**試した内容を残したいときは `test` を選んでください。** `demo` では Web または MCP の起動時、自動再起動時、起動中に `--web` で開き直したときに、[サンプルデータ](../backend/internal/app/demo.yaml)からデモ用のデータベースが復元されます。CLI ではデータが空のときだけサンプルが読み込まれます。ページを開くか CLI を実行すると、未編集のサンプルの予定や期限が今日を基準に更新されます。URL を直接開いたり、ページを再読み込みしたりしても初期化されません。

## ステータス別のフック

イシューが「作業中」に変わったら Notion のチケットを更新し、「完了」に変わったら GitHub の Issue を閉じる、といった処理を Mac 上の CLI で実行できます。**Web サーバー、CLI、MCP ともに既定では無効です。**

`~/kifu.yaml` の使いたいモードにだけ `hooks` を追加し、`enabled: true` を指定します。[関連URLで連携先を選ぶ](#関連urlで連携先を選ぶ)場合は組み込みアダプターも使えます。次の例では個人用の「完了」で 2 つのコマンドが上から順に実行されます。使わないステータスは省略できます。

```yaml
personal:
  hooks:
    enabled: true
    on_status:
      backlog:     # いつかやる
        - command: ~/.kifu/scripts/update-notion.sh
      todo:        # やる
        - command: ~/.kifu/scripts/update-notion.sh
      in_progress: # 作業中
        - command: ~/.kifu/scripts/update-notion.sh
      waiting:     # 待ち
        - command: ~/.kifu/scripts/update-notion.sh
      done:        # 完了
        - command: ~/.kifu/scripts/update-notion.sh
        - command: ~/.kifu/scripts/close-github-issue.sh
      archived:    # アーカイブ
        - command: ~/.kifu/scripts/archive-notion.sh
```

指定した状態に変わったときだけ実行されます。新規作成、同じ列での並べ替え、タイトルだけの変更、アーカイブからの復元では実行されません。完了済みのイシューをアーカイブすると `archived` だけが実行されます。取り消しでステータスが変わったり、再びアーカイブされたりした場合も対象です。

`command` には実行ファイル名かパスを指定します。固定の引数は同じ項目に `args: ["--sync", "ticket"]` のように書きます。シェルによる展開はありません。設定を変更したら Web サーバーと MCP を再起動してください。CLI は実行ごとに設定を読み込みます。Mac の `/usr/bin/python3` と `/usr/bin/ruby` を使います。

### 関連URLで連携先を選ぶ

イシューの「関連URL」に GitHub の Issue や Notion のチケットの URL を登録しておくと、棋譜の ID と外部の ID の対応表を用意せずに連携できます。次の例では「完了」に変えたときに、`example/app` の Issue を閉じ、Notion の「ステータス」を「完了」に変更します。登録していないサービスの処理は実行されません。

```yaml
personal:
  hooks:
    enabled: true
    on_status:
      done:
        - adapter: github.close
          match: "github.com/example/app/issues/*"
        - adapter: notion.status
          property: ステータス
          status: 完了
```

| 組み込みアダプター | 対象と準備 |
| --- | --- |
| `github.close` | `github.com/所有者/リポジトリ/issues/番号` に対して `gh issue close` を実行します。事前に `gh` でログインしてください。`match` を省略すると全リポジトリが対象です。 |
| `notion.status` | `app.notion.com/p/ページID`、`www.notion.so`、`notion.so` の URL からページ ID を取り出し、付属の CLI が [Notion API](https://developers.notion.com/reference/patch-page) でステータスを更新します。起動環境の `NOTION_TOKEN` に対象ページを更新できるトークンを設定してください。`property` はステータス型のプロパティ名（既定は `Status`）、`status` は変更先の選択肢名です。 |

同じ Issue やページへのリンクが複数あっても、組み込みアダプターは設定項目ごとに同じ対象を 1 回だけ更新します。Notion のデータベースで開いたチケットの URL では、`?p=` のページ ID が優先されます。共有環境では編集者が追加したリンクも対象になるため、`match` でリポジトリを絞り、Notion の接続には連携したいページだけを共有してください。

### 自作のアダプターを使う

`hooks.adapters` に名前を付けておくと、複数のステータスで同じ処理を使えます。1 か所でしか使わない場合は `match`、`command`、`args` をそのままステータスの下に書けます。

```yaml
personal:
  hooks:
    enabled: true
    adapters:
      sync-ticket:
        match: "tickets.example.org/tasks/*"
        command: ~/.kifu/scripts/sync-ticket.sh
        args: ["{url}"]
    on_status:
      in_progress:
        - adapter: sync-ticket
      done:
        - adapter: sync-ticket
        - match: "github.com/example/app/issues/*"
          command: gh
          args: ["issue", "close", "{url}"]
```

- `match` にはスキームを除いたホスト名とパスを書きます。ホスト名は大文字と小文字を区別せず完全一致で比較します。パスは大文字と小文字を区別し、`*` は `/` を含む任意の文字列に一致します。クエリとフラグメントは比較しません。
- 一致した URL ごとに登録順に 1 回実行されます。同一の URL は重複を除きます。`args` の独立した要素 `"{url}"` に、クエリやフラグメントも含む元の URL が 1 引数として渡されます。URL はシェルの命令として評価しないでください。
- `match` がない通常の `command` は、関連URLの有無や件数にかかわらず従来どおり 1 回実行されます。どのコマンドにも更新時の JSON が標準入力に渡されます。

### 更新内容を CLI に渡す

各コマンドの標準入力に同じ JSON が 1 件ずつ渡されます。`issue` は保存した時点のイシューです。ステータスの変更時には `from_status` と `to_status` が、アーカイブ時には `entered_archive: true` が含まれます。

```json
{"source":"web","action":"move","from_status":"todo","to_status":"done","issue":{"id":42,"version":3,"kind":"issue","title":"表示を確認する","status":"done","related_urls":["https://github.com/example/app/issues/123"]}}
```

- 従来の更新全般を対象にするには、`on_status` と同じ階層の `issue_updated` にコマンドのリストを指定します。編集、かんばん移動、TODO のチェックと解除、アーカイブと復元、取り消しの際に、ステータス別のコマンドより先に実行されます。
- モードに `hooks` がない場合は、1.30.0 と同じく `KIFU_ENABLE_HOOKS=1` と `~/.config/kifu/hooks/<モード名>/issue-updated` を併用できます。`KIFU_ENABLE_HOOKS=0` で YAML の設定も一時的に無効にできます。
- フックは起動ユーザーの権限で実行されます。共有サーバーではほかの利用者の編集でも動きます。信頼できる設定ファイルだけを使い、本文や URL をシェルの命令として実行しないでください。
- 標準出力は破棄されます。失敗やコマンドごとの 30 秒のタイムアウトは標準エラーに表示され、次のコマンドが実行されます。保存結果は変わりません。CLI は実行終了を待ちます。自動再試行はありません。フックから呼ぶ棋譜では再実行を防ぐためフックが無効になります。

## バックアップと復元

v1.13.0 から、既存の SQLite データベースとイシューの画像を `~/.kifu/<モード名>/backups/` に ZIP で保存します。Web・CLI・MCP の起動時と起動中の 1 時間ごとに確認し、当日分（UTC）がなければ作成します。自動保存分は直近 7 世代を保持します。デモは自動保存の対象外です。

```sh
kifu --mode test backup create
kifu --mode test backup list
```

復元するときは、同じモードの Web と MCP を停止し、開いていたタブを閉じます。`backup list` に表示されたファイル名を指定してください。

```sh
kifu --mode test backup restore auto-20261216.zip --confirm
```

復元前に ZIP と SQLite の整合性を検査し、現在のデータがあれば `before-restore-*.zip` に退避します。退避に失敗した場合は復元を中止します。復元後も新しい画像ファイルは残ります。手動保存分と復元直前の退避分は自動削除されません。

ZIP にはタスクや資料が含まれます。`directory.json`、Google のキャッシュとアクセストークンは含まれません。JSON の名簿は [CLI で書き出して](team.md#json-でユーザーと所属を管理する)別途保管してください。Mac の故障に備えるには安全な別の保存先にもコピーしてください。`~/kifu.yaml` とブラウザの下書きは含まれません。データベースの移行後は同じモードで使う Web・CLI・MCP の版を揃えてください。

## 設定ファイル

「すべてのイシュー」の初期表示を絞り込むには、Mac の `~/kifu.yaml` にモードの正式名と [検索条件](usage.md#絞り込み) を指定します。設定ファイルがなくても起動できます。

```yaml
production:
  default_query: ""
development:
  default_query: "status:todo"
test:
  default_query: ""
```

変更後は Web サーバーを再起動してください。上の例では、開発環境で「すべてのイシュー」を選んだときに、「やる」のイシューだけが表示されます。ダッシュボードの集計や CLI と MCP の検索には適用されません。

## ログイン設定

[チーム利用ガイド](team.md)では、外部名簿との対応付けや、ログイン後の通知・個人ビューの使い方を説明します。

ローカルで一人で使う場合は設定不要です。既定ではログイン画面を表示せず、外部の認証サービスにも接続しません。Google などの OAuth ログインはまだ利用できません。

ID とパスワードを使う場合は、まず対象のモードにユーザーを登録します。次の例では本番用のデータベースに登録します。

```sh
kifu --mode prd user password editor-a
kifu --mode prd user password editor-b
```

ID には英数字・下線・ハイフンを使い、パスワードは 15 文字以上、1024 バイト以内で入力します。同じ ID で再実行するとパスワードを変更できます。パスワードはコマンド引数や設定ファイルに書かず、対話入力か標準入力で渡します。

`~/kifu.yaml` に次の設定を書いて棋譜を再起動します。ログイン設定は `personal` 以外に適用されます。ユーザーと名簿はモードごとに登録します。

```yaml
auth:
  password: true
  # host: kifu.example.org
collaboration:
  enabled: true
  # stun: stun:stun.example.org:3478
```

Web 画面とデータ API が Basic 認証を要求します。共同編集だけを止める場合は `collaboration.enabled` を `false` にしてください。ID とパスワードでのログインは引き続き必要です。リモート利用では [サーバーの制約](#サーバーの制約) も確認してください。

SQLite の `users` は棋譜内のユーザー ID と表示用の ID を持ち、`credentials` に認証方法ごとの情報を保存します。パスワードは個別のソルトを使った PBKDF2-HMAC-SHA256 のハッシュとして保存します。バックアップにも認証情報が含まれます。復元後は復元時点のパスワードが有効になります。

## 本文の共同編集

共同編集は既定でオフです。`~/kifu.yaml` に次の設定を書くか、`collaboration` 自体を省略すると、参加ボタンは表示されず、接続仲介の API も登録されません。

```yaml
collaboration:
  enabled: false
```

### 参加者を登録する

同じ棋譜サーバーを使う、互いに信頼できるメンバー向けの機能です。[ID とパスワード](#ログイン設定) で参加できます。メンバー全員がすべてのイシューを閲覧できます。閲覧のみのメンバーは本文の共同編集にも参加できません。従来の担当者名 `users` とは独立しています。ログインと担当を結び付けるには[チーム利用ガイド](team.md)を参照してください。CLI と MCP は従来どおりローカルで使えます。

既存のトークン認証も使えます。`auth.password` と `collaboration.members` は併用できません。トークン認証を使う場合は次の手順で設定します。

1. メンバーごとに次のコマンドを実行します。1 行目はログイン用トークン、2 行目は設定用の SHA-256 ハッシュです。トークンは本人だけに安全な手段で渡してください。

   ```sh
   token=$(openssl rand -hex 32)
   printf '%s\n' "$token"
   printf '%s' "$token" | shasum -a 256 | cut -d " " -f 1
   unset token
   ```

2. `~/kifu.yaml` の最上位に次の設定を書きます。例の値は各メンバーのハッシュ（64 桁の16進数）に置き換えてください。英数字・下線・ハイフンの ID を使い、異なる認証情報を 2 人分以上登録してください。

   ```yaml
   collaboration:
     enabled: true
     members:
       editor-a: "<1人目のハッシュ>"
       editor-b: "<2人目のハッシュ>"
     # host: kifu.example.org
     # stun: stun:stun.example.org:3478
   ```

3. 棋譜を再起動し、ブラウザでメンバー ID とログイン用トークンを入力します。メンバーを切り替える場合は別のブラウザプロファイルを使ってください。ブラウザには認証情報や下書きが残るため、プロファイルをほかの人と共有しないでください。

### 一緒に編集する

保存済みのイシューを開き、本文欄の「共同編集に参加」を各自で押します。同じ版の本文に最大 6 人が参加できます。未保存の本文があるときは、先に保存して開き直してください。

- 参加中は、本文の変更とカーソル位置をほかの参加者に送信します。参加メンバーの ID とカーソルの行・列が表示されます。既定の直接接続では、相手に IP アドレスが伝わる場合があります。途中参加者にも編集中の内容が共有されます。
- 入力を終え、変更が届いたことを確認してから代表者が「保存」を押します。タイトルやステータスなど本文以外の変更は共有されません。保存時に版が変わっていた場合は上書きを防ぎます。参加を終了しても相手に届いた変更は取り消せません。
- 本文は 10 万文字まで、1 回の差分は 48 KiB までです。未保存の画像を追加した場合や通信を復旧できない場合は共同編集を終了します。画面に残った本文を確認して通常どおり保存できます。
- Go は接続を仲介し、接続後も約 15 秒間隔で参加者を確認します。ほかの参加者がいない場合は約 2 分で待機を終了します。

### 共同編集の通信方式

サーバーの `~/kifu.yaml` で、既存の `collaboration` に `transport` を追加します。ログイン設定はそのままにしてください。変更後は棋譜を再起動し、各参加者が画面を再読み込みします。

```yaml
collaboration:
  enabled: true
  transport: websocket
```

| transport | 本文の差分とカーソルの通信経路 | 注意点 |
| --- | --- | --- |
| `p2p`（既定） | 参加者同士が WebRTC で直接接続 | 相手に接続元 IP アドレスが伝わる場合があります。 |
| `turn` | Cloudflare TURN が暗号化された WebRTC 通信を中継 | 下記の認証情報が必要です。 |
| `websocket` | 棋譜の Go サーバーが WebSocket で中継 | サーバーで編集中の内容を読み取れます。 |

中継を選んだ場合、参加者間で接続元 IP アドレスを交換しません。中継できないときも直接接続には切り替わりません。どの方式でも、代表者が保存するまで編集内容は SQLite に反映されません。

#### WebSocket を使う場合

別の中継サーバーや Cloudflare の鍵は不要です。HTTPS プロキシで `/api/collaboration/socket` の WebSocket 接続を許可してください。ほかの参加者がいるときに接続し、同じイシューの同じ版に参加したブラウザにだけ差分を転送します。サーバーに未保存の差分を蓄積しません。

参加セッションが有効な間に WebSocket が切れると、ブラウザが再接続を試みます。途中参加時と再接続時には、各ブラウザが保持する保存版からの差分を送り直します。この差分にも 48 KiB の上限があります。再接続できない場合は画面に残った本文を確認し、必要な変更を保存してください。

### Cloudflare TURN を使う場合

参加者同士に WebRTC の接続元 IP アドレスを知らせたくない場合や、直接接続できないネットワークでは、Cloudflare に暗号化された通信を中継させられます。Cloudflare には接続元 IP アドレスが伝わります。[通信量に応じた料金](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)が発生する場合があります。

1. [Cloudflare Realtime TURN](https://developers.cloudflare.com/realtime/turn/generate-credentials/) で TURN Key ID と API トークンを取得します。
2. サーバーの `~/kifu.yaml` で、既存の `collaboration` に次の設定を追加します。ログイン設定と `collaboration.enabled: true` は維持してください。API トークンを含むファイルはサーバーの実行ユーザーだけが読めるようにし、Git に登録しないでください。

   ```yaml
   collaboration:
     enabled: true
     transport: turn
     cloudflare_turn:
       key_id: "<TURN Key ID>"
       api_token: "<TURN API Token>"
   ```

3. 棋譜を再起動し、各参加者が画面を再読み込みします。

有効時は全員が TURN 経由で接続し、`stun` の設定は使いません。接続に失敗しても直接接続には切り替わりません。発行用の API トークンはサーバーに残り、ブラウザには相手がいるときだけ有効期間 12 時間の認証情報が渡されます。長時間の編集で接続が切れた場合は、本文を保存してから再参加してください。

以前の設定で `transport` を省略し、`cloudflare_turn.enabled: true` を指定している場合も TURN が有効です。ほかの方式に変更するときは `cloudflare_turn` 全体を削除し、`transport` に `p2p` または `websocket` を指定してください。

### サーバーの制約

標準の Mac 版は引き続きループバックにのみ公開します。別端末から接続する場合は、信頼できる HTTPS プロキシの背後でサーバーを動かし、`host` に公開ホスト名を指定してください。プロキシは Host を保持し、`X-Forwarded-Proto` を上書きしてください。Go のポートを直接公開しないでください。`host` を設定すると Codex の音声 API とデモのリセット API を無効にします。公開環境で認証を無効にするときは、外部からのアクセスを先に閉じてください。

接続情報は Go プロセスのメモリに保持するため、単一インスタンスで使ってください。Cloud Run のローカルファイルに SQLite や画像を永続保存することはできません。この設定だけでクラウドの永続ストレージは用意されません。必要に応じて信頼できる STUN サーバーを `stun` に指定してください。直接接続の可否はネットワーク環境によって異なります。

## 担当者を登録する

`~/kifu.yaml` の最上位に `users` を追加し、Web サーバーと MCP を再起動してください。CLI は実行ごとに読み込みます。

```yaml
users:
  - XXX XX
  - X XX
  - XXXX XXX
```

名前で担当者を識別します。同じ名前は一つにまとめます。名前を変更した場合、既存のイシューには元の名前と工数が残ります。デモでは設定に加えて架空の担当者 4 人を選べます。

## 確認事項の参照先を追加する

GitHub と Notion は初期設定で使えます。ほかのサービスを追加するには、`~/kifu.yaml` の最上位に `review_platforms` を書きます。`personal` 以外のモードで共通です。次の例では Jira のサイト名を自分の環境に合わせて変更してください。

```yaml
review_platforms:
  jira:
    name: Jira
    base_url: https://example.atlassian.net/browse/
    path_pattern: '[A-Z][A-Z0-9_]*-[1-9][0-9]*'
    hint: TEAM-123
```

Web と MCP は再起動すると設定を読み込みます。CLI は実行ごとに読み込みます。`kifu config` または MCP の `get_config` で登録内容を確認できます。

この例では、確認事項の参照先に `https://example.atlassian.net/browse/TEAM-123` を貼ると、`platform` に `jira`、`path` に `TEAM-123` が保存されます。Jira を選んで `TEAM-123` だけ入力しても同じ結果になります。

- `jira` の部分は小文字の英字で始まる識別子です。英小文字、数字、`_`、`-` を使えます。`github` と `notion` は予約済みです。
- `base_url` は必須です。認証情報、クエリ、フラグメントを含まない HTTPS URL を指定します。複数の候補がある場合は最も長く一致するものを使います。
- `name` は表示名、`hint` は入力例です。どちらも省略できます。表示名の既定値は識別子です。
- `path_pattern` は相対パス全体に適用する Go の正規表現です。省略しても、パスは英数字と `.`、`_`、`~`、`-`、区切りの `/` に限ります。空の区間や `.`、`..` だけの区間は使えません。

設定を削除しても過去の確認事項には識別子とパスが残ります。リンクは現在の設定から作るので、別のサービスには新しい識別子を使ってください。

## 自動リロード

Mac に Command Line Tools がある場合、Web サーバーの起動中は次の変更が監視されます。

- `development` と `demo` では、`front/` と `backend/` のソース、SQL、デモデータ、Dockerfile、`.dockerignore`、`VERSION` などが対象です。`dist/` と `node_modules/` は除外されます。
- `production` ではバージョンの変更が対象です。Homebrew で更新すると新しいインストール先が読み込まれます。更新の自動ダウンロードはありません。
- `test`、CLI、MCP、単発の `build` では監視されません。

ビルド中やビルドに失敗した場合も現在のバージョンを使えます。成功すると同じポートで新しいコンテナに切り替わります。編集中や録音中の場合は、編集画面やタブを閉じてから数秒後に切り替わります。切り替え中は一時的に接続が途切れ、ページの再読み込み後にビュー、表示方法、絞り込み条件が復元されます。

## アップデート

v2.0.0 でイシューの優先度を廃止しました。CLI の `--priority` と API の `priority` を使っている場合は、呼び出しから外してください。以前のビューや URL に含まれる `priority:` 条件は無視されます。その条件だけのビューには、絞り込み前の一覧が表示されます。

> [!WARNING]
> **1.0.0 より前の版から更新する場合**は、先に Web と MCP の両方を停止し、使っているモードの[データディレクトリ](#モードと保存先)を丸ごとバックアップしてください。更新後の初回起動で既存の項目に `version = 1` が設定されます。移行後のデータベースでは旧版を起動できません。

```sh
brew upgrade s4na/kifu/kifu
kifu --version
```

Web と MCP は同じバージョンで起動し、開いていたページを再読み込みしてください。

## 困ったとき

| 症状 | 確認すること |
| --- | --- |
| 初回起動に時間がかかる | Docker が起動しているか、ネットワークにつながっているか確認します。`kifu build` でビルドだけを実行すると、失敗した箇所を確認できます。 |
| ブラウザが開かない | ターミナルの起動ログを確認し、[モード別の URL](#モードと保存先) を直接開きます。 |
| Web、CLI、MCP で見える項目が違う | モードをそろえ、画面の「絞り込み」と `default_query`、アーカイブの指定を確認します。 |
| 保存時に他の操作による更新を通知された | 編集内容をコピーしてから、[最新の内容に変更を反映](usage.md#同時に編集したとき)します。 |

### 音声入力を使うには

Mac 版のマイクの右上の「？」は、音声を使えるか確認できていない印です。「？」が付いていてもマイクを押せます。押すと Codex App Server で ChatGPT のログインと音声対応モデルを確認し、利用できればそのまま録音を始めます。接続に失敗した場合や、確認中にキャンセルした場合は録音しません。接続できない間は、画面が表示されていると約 10 秒ごとに再確認します。タブに戻ったときやネットワークの復帰時にも確認します。接続確認では録音や文字起こしを行いません。

公開ホスト名を設定したクラウド版では、Codex への接続確認はありません。マイクを押して「ダウンロードして使う」を選ぶと、Hugging Face からモデルが、棋譜から実行ファイルが読み込まれます。ブラウザのキャッシュが消えると再ダウンロードが必要です。

Codex での[音声入力](usage.md#音声入力)に必要な Command Line Tools と、ブラウザのマイク権限を確認してください。Codex は ChatGPT.app、Codex.app、`PATH` 上のネイティブ版の順に検索されます。

ChatGPT アカウントで Codex にログインし、音声入力に対応したモデルを使えるか確認します。認証情報はファイルに保存してください。既定の場所は `~/.codex/auth.json` です。`CODEX_HOME` を指定した場合は、その中の `auth.json` が使われます。認証ファイルの内容を Issue やログに貼り付けないでください。
