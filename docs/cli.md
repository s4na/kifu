# コマンドライン

[README](../README.md) / コマンドライン

**目次**

- [最初のイシュー](#最初のイシューを作る)
- [操作一覧](#操作一覧)
- [親子関係](#親子関係を作る)
- [ツリー表示](#todo-までツリーで見る)
- [更新と同時編集](#一部だけを更新する)
- [TODO](#todo-を編集する)
- [作業ログ](#作業ログ)
- [アクティビティ](#アクティビティ)
- [確認事項](#確認事項と回答)
- [コメント](#コメントと返信)
- [検索と保存ビュー](#検索と保存ビュー)
- [アーカイブ](#アーカイブと復元)

## 最初のイシューを作る

[棋譜をインストール](../README.md#クイックスタート)して Docker を起動します。Web サーバーを起動する必要はありません。まずは普段の作業と別のデータベースを使う `test` で試します。

```sh
kifu --mode test config
kifu --mode test issue create --title '配色を確認する' --status todo --tags UI,デザイン
kifu --mode test issue list --query 'status:todo tag:UI'
```

上のコマンドが成功すると、結果が標準出力に JSON で返されます。イシューの一覧は配列です。失敗すると標準エラー出力に理由が表示され、終了コードは 0 以外になります。以下の例では、ID と版番号を実際に返された `id` と `version` に置き換えてください。

`--mode` は対象の種類より前に指定します。[モード](setup.md#モードと保存先)が同じなら、Web、CLI、MCP で同じデータを使います。Homebrew 版の既定は `production`、リポジトリの `bin/kifu` は `development` です。`config` で現在のモード、Web の初期検索条件、[確認事項の参照先一覧](setup.md#確認事項の参照先を追加する)を確認できます。

## 操作一覧

個人用のデータには `kifu --mode personal issue list` のようにアクセスします。チームで JSON 名簿を使う場合は、サーバーの管理者が `directory import`、`directory export`、`user show ID`、`user save` で[名簿とユーザーを管理](team.md#json-でユーザーと所属を管理する)できます。ログイン用のパスワードは [`user password ID`](setup.md#ログイン設定) で登録します。

`kifu search '公開 日程'` で[全文検索](usage.md#全文検索と直接リンク)できます。次の 30 件を取得するには、結果の `next` を `--offset` に指定します。例として `kifu search --offset 30 '公開 日程'` で続きを取得できます。[バックアップと復元](setup.md#バックアップと復元)には `kifu backup` を使います。

`kifu [--mode モード] 種類 操作 [ID] [オプション]` の順に指定します。下表は `initiative`、`project`、`issue`、`view` の操作です。[確認事項](#確認事項と回答)には `review` を使います。`kifu --help` で概要を、`kifu issue create --help` で作成時のオプションを確認できます。

| 操作 | 対象 | 用途 |
| --- | --- | --- |
| `list [--query 条件]` | 全種類 | 一覧・検索 |
| `tree [ID] [--all]` | ビュー以外 | 配下の項目と TODO をツリー表示 |
| `show ID` | 全種類 | アーカイブ済みを含む 1 件の詳細 |
| `create --title タイトル` | 全種類 | 新規作成 |
| `edit ID` | 全種類 | 指定した項目だけ更新 |
| `archive ID` / `restore ID` | 全種類 | アーカイブ・復元 |
| `comments ID` / `comment ID` | ビュー以外 | コメントの閲覧・投稿・返信 |
| `check ID` / `uncheck ID` | イシュー | TODO のチェック・解除 |
| `run ID` | ビュー | 保存した条件でイシューを検索 |

## 親子関係を作る

`--parent` に親の ID を指定します。イシューの親に別のイシューを指定すると、サブイシューになります。

```sh
kifu --mode test initiative create --title '読書体験を改善する'
kifu --mode test project create --title '本棚のリニューアル' --parent 2
kifu --mode test issue create --title '検索を追加する' --parent 3
kifu --mode test issue create --title '検索欄を作る' --parent 4
```

## TODO までツリーで見る

`tree` は指定した項目を先頭に、配下の項目と TODO をテキストで表示します。サブイシューも最後の階層まで展開します。

```sh
kifu --mode test initiative tree 2
kifu --mode test project tree 3
kifu --mode test issue tree 4
```

たとえば、上の例のイシューに TODO を追加すると、目標から次のようにたどれます。`[x]` は完了、`[ ]` は未完了です。

```text
目標 #2 読書体験を改善する
└── プロジェクト #3 本棚のリニューアル
    └── イシュー #4 検索を追加する [作業中]
        ├── [x] 検索対象を決める
        └── イシュー #5 検索欄を作る [待ち]
            └── [ ] キーボード操作を確認する
```

- `kifu tree` は目標に属さないプロジェクトやプロジェクトに属さないイシューも含めて、全体を表示します。
- `kifu project tree` のように ID を省くと、その種類の全件を起点にします。`kifu issue tree` ではサブイシューを親の下に一度だけ表示します。同じ階層の項目は ID 順、TODO は登録した順に並びます。
- アーカイブ済みの項目は、ID で指定した項目と、表示する項目の親を除いて省きます。`kifu project tree 3 --all` でアーカイブ済みの項目もすべて表示できます。

## 一部だけを更新する

`edit` では指定しなかった値が保持されます。イシューではタイトル、親、本文、[ステータス](usage.md#絞り込み)、期限、タグ、TODO を変更できます。

```sh
kifu --mode test issue show 4
kifu --mode test issue edit 4 --version 1 --status in_progress --due 2027-01-15
kifu --mode test issue edit 4 --body 'タイトルと著者で検索する' --tags UI,検索
kifu --mode test issue edit 4 --status done
```

`--version` を指定すると、確認した版から変わっていない場合だけ保存されます。省略時はコマンド実行時に読み取った版が使われます。競合したら `show` で最新の内容を確認し、必要な変更だけを反映してください。

目標、プロジェクト、イシューには `--planned-start 2026-12-16 --planned-end 2026-12-29` で作業予定期間を指定できます。両日を含みます。解除するときは `--planned-start '' --planned-end ''` を指定します。

親を外すには `--parent 0`、期限やタグを消すには `--due ''` や `--tags ''` を指定します。タグを指定すると一覧全体が置き換わります。

[繰り返し](usage.md#繰り返し)も指定できます。`--recurrence` は `daily`・`weekdays`・`business`・`weekly`・`monthly`・`yearly` から選びます。空文字で解除できます。繰り返す場合は期限が必要です。

```sh
kifu --mode test issue create --title '月次報告' --due 2027-01-31 --recurrence monthly
```

条件はセミコロンでつなぎ、全体を引用符で囲みます。`calendar list` でカレンダーの ID を調べ、`calendar preview` で次回以降の期限を最大5回分確認できます。既存のイシューでは `--id` も指定すると休日調整前の日付が使われます。

```sh
kifu --mode test calendar list
kifu --mode test calendar preview --due 2027-01-25 --recurrence 'monthly;day=25;adjust=previous'
kifu --mode test issue create --title '月末の締め' --due 2027-01-29 --recurrence 'monthly;business=-1'
```

- `interval=2` は2単位ごとです。1〜365を指定できます。`weekdays` は月〜金で間隔は固定です。`business` は営業日を数えます。
- `weekly;days=135` は月・水・金です。日曜を0、土曜を6として指定します。
- 月ごとの指定には `day=25`（25日）、`last=1`（月末）、`nth=2:2`（第2火曜）、`nth=L:5`（最終金曜）、`business=3`（第3営業日）、`business=-1`（最終営業日）のいずれかを使います。
- `yearly;month=4;day=1` は毎年4月1日です。
- `adjust=previous` は前営業日、`adjust=next` は翌営業日、`adjust=skip` は休日の回を飛ばします。営業日を数える場合は不要です。休日調整や営業日指定に `calendar=1` のように追加カレンダーの ID を付けられます。標準の場合は省略します。
- `until=2027-12-31` で終了日を指定できます。詳しくは[繰り返しと営業日](usage.md#繰り返し)を参照してください。

## TODO を編集する

個人用で名簿がないときは `user` に `自分` を指定します。実績工数は `actual_hours` に時間単位で指定します。旧形式の `hours` は実績に算入しません。

担当者ごとの実績工数を指定するには、[登録済みの名前](setup.md#担当者を登録する)と時間を `--assignments` に全員分渡します。指定を省くと現在の分担が残り、`--assignments '[]'` で全員を外せます。

```sh
kifu --mode test issue edit 7 --assignments '[{"user":"XXX XX","actual_hours":3},{"user":"X XX","actual_hours":2.5}]'
```

`--todos` には順番どおりに全件を JSON 配列で渡します。追加・削除・並べ替えをするときは、`show` で確認したチェック状態と版番号を使います。すべて削除するときは `--todos '[]'` を指定します。

```sh
kifu --mode test issue edit 5 --version 1 --todos '[{"title":"表示を確認","done":false}]'
kifu --mode test issue check 5 --index 0 --title '表示を確認'
kifu --mode test issue uncheck 5 --index 0 --title '表示を確認'
```

`--index` は 0 から数えます。位置とタイトルが一致した TODO だけが更新されます。`check` と `uncheck` にも `--version` を指定できます。

## 作業ログ

[登録済みの担当者](setup.md#担当者を登録する)を指定します。イシューに割り当てる場合は `--issue` に ID を指定します。日時は入力した現地時刻のまま扱われます。[作業時間の集計方法](usage.md#カレンダーと作業ログ)も確認してください。

```sh
kifu work create --user "XXX XX" --start 2026-04-01T09:07 --end 2026-04-01T10:23 --issue 7
kifu work list --user "XXX XX" --month 2026-04
```

作業ログの ID が 1 の場合、`kifu work edit 1 --end 2026-04-01T10:32 --issue 0` で終了時刻を変更してイシューの割り当てを外せます。`kifu work delete 1` で記録を削除できます。

## アクティビティ

`kifu activity list` で[変更履歴](usage.md#アクティビティ)を新しい順に 50 件取得できます。`--item 7` で項目を、`--source mcp` で操作元を絞れます。続きがあれば `next` の値を `--before` に渡してください。

## 確認事項と回答

### 実行指示付きの確認事項

`kifu skill list` で手順の一覧、`kifu skill get review` で MCP と共通の手順を表示できます。Docker を起動する前でも読めます。

元のスレッドから質問を作り、同じモードの Web で回答します。パスワード認証や共同編集を使う場合は、信頼できる回答者を `--reviewer` で指定してください。

```sh
kifu --mode test review create --issue 4 --question '表示順は？' \
  --choices '[{"label":"新着順","description":"更新が見つけやすい","recommended":true,"instruction":"一覧を新着順にしてください。"},{"label":"書名順","description":"名前で探せる","instruction":"一覧を書名順にしてください。"}]'
```

作成結果の `wait_key` は待機に使うキーです。一覧には出ません。他のスレッドに渡さず、元のスレッドで `kifu --mode test review wait KEY` の KEY を置き換えて実行してください。複数のキーを空白で区切ると、説明の依頼はその都度、実行依頼は全件の確定後に指定順で返ります。作成直後に回答された場合も受け取れます。

- `explain` は元のスレッドで説明だけを返し、同じキーで待ち直します。
- `pending` は 30 分間に依頼が届かなかった場合です。同じキーで再開できます。
- `execute` は `messages[].text` に選んだ指示と補足が入ります。元の依頼と権限の範囲で進めてください。

依頼は一度だけ受け取れます。待機コマンドが停止中でも依頼は残ります。取得後に通信が切れた場合は履歴とスレッドを照合してください。[待機中の Codex に外から送る手順](development.md#待機中の-codex-に回答を返す)もあります。

### 通常の確認事項

`kifu review list --query 'platform:github path:example/books 承認'` のように[検索条件](usage.md#確認事項と回答履歴)を指定できます。検索時は未確認と回答済みの両方が対象です。`--state` で絞れます。検索条件に `state:` があればそちらを優先します。

同じイシューに複数の質問を追加できます。`review list` では、アーカイブ済みを含む全イシューの未確認の質問が `reviews` 配列に返されます。

```sh
kifu --mode test review create --issue 4 --question '著者名も検索対象に含めますか？' \
  --body '現在はタイトルだけを検索できます。'
kifu --mode test review create --issue 4 --question '並び順は？' \
  --kind choice --option 新着順 --option 書名順 \
  --format html --body '<p>最初の表示順を選んでください。</p>'
kifu --mode test review list
kifu --mode test review answer 2 --answer 新着順 --reason '新しい本を先に紹介するため'
kifu --mode test review list --issue 4 --state all
```

`review create` に `--reviewer google:123` のように名簿のユーザー ID を指定すると、本人に通知が届きます。回答者を指定した質問には、名簿 ID と対応するアカウントで本人が Web にログインして回答します。CLI からは回答できません。

資料はテキスト（既定）か `--format html` なら省略できます。`--format ui` では `--body` に[対話型 UI](development.md#対話型-ui) の JSON を渡します。`answer` の後には **確認事項の ID** を指定します。理由は任意です。

| `--kind` | `--answer` に指定する値 |
| --- | --- |
| `approval`（既定） | `approve`（承認）または `return`（差し戻し） |
| `choice` | `--option` で指定した 2 件以上の選択肢のいずれか |
| `text` | 自由記述 |

参照先が分かる場合は `review create` に `--platform github --path example/books/pull/12` のように指定します。[対応する URL](usage.md#確認事項と回答履歴) を `--path` に渡す場合、`--platform` は省略できます。

回答済みの質問だけを読むには `--state answered`、特定の質問に絞るには `--id 確認事項ID` を使います。回答は上書きできません。再確認する場合は、同じイシューで `review create` に `--previous 回答済みの確認事項ID` を指定します。元の回答 1 件につき 1 件だけ再確認できます。

## コメントと返信

```sh
kifu --mode test project comment 3 --body '検索対象を確認します'
kifu --mode test project comments 3
kifu --mode test project comment 3 --reply-to 1 --body 'タイトルと著者が対象です'
```

`--reply-to` には同じ項目でスレッドを開始したコメントの ID を指定します。

## 検索と保存ビュー

`kifu icon search 調査` でアイコンを検索すると、`icons` に `:search:` などの候補が最大24件返ります。名前、英語のキーワード、主な日本語の作業名で検索できます。続きがある場合は `next` の値を `--offset` に指定します。

Web と同じ[絞り込み条件](usage.md#絞り込み)を使えます。Web の初期検索条件は自動では適用されません。

```sh
kifu --mode test issue list --query 'under:3 tag:UI'
kifu --mode test view create --title 'リリース予定' --display schedule --query 'under:3'
kifu --mode test view edit 6 --query 'under:3 status:backlog'
kifu --mode test view run 6
```

`--display` は Web で開いたときの表示方法です。`list`（既定）、`kanban`、`schedule`、`gantt` から選びます。`view run` ではビューの設定と、条件に一致するイシューが ID 順で返されます。`schedule` の場合は、リリース日を設定したイシューだけが対象です。

## アーカイブと復元

```sh
kifu --mode test issue archive 4
kifu --mode test issue list --query 'archived:true'
kifu --mode test issue restore 4
```

アーカイブしても子の状態やコメントは変わりません。アーカイブ済みと未アーカイブをまとめて検索するには `archived:all` を使います。
