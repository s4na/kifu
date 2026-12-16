# Google Workspace の名簿を読み込む

Web サーバーの起動時に Directory API からユーザー、職種、グループ、所属を直接読み込めます。JSON に書き出してから取り込む方法も選べます。Google 側のデータは変更しません。ログイン設定は[別途必要です](setup.md#ログイン設定)。メールアドレスが一致してもログイン用のアカウントとは自動で結び付きません。

## 初回の準備

1. Google Cloud で Admin SDK API を有効にします。ユーザー、グループ、所属を閲覧できる管理者の権限で [OAuth 2.0 のアクセストークン](https://developers.google.com/workspace/guides/create-credentials)を取得します。使う[読み取り専用スコープ](https://developers.google.com/workspace/admin/directory/v1/guides/authorizing)は次の 2 つです。

   - `https://www.googleapis.com/auth/admin.directory.user.readonly`
   - `https://www.googleapis.com/auth/admin.directory.group.readonly`

2. [groups.list](https://developers.google.com/workspace/admin/directory/reference/rest/v1/groups/list) の `id` で、棋譜に取り込む Google グループを選びます。下の例の ID は架空です。グループ名やメールアドレスが変わっても、同じ ID を使い続けます。

## 起動時に直接読み込む

[ログイン設定](setup.md#ログイン設定)に従って各メンバーのパスワードを登録します。次の例では `~/kifu.yaml` に Google グループの ID と、[users.list](https://developers.google.com/workspace/admin/directory/reference/rest/v1/users/list) のユーザー ID を指定します。ID を確認するには後述の書き出しも使えます。

```yaml
auth:
  password: true
directory:
  source: google
  google:
    teams: ["01developers"]
    groups: ["02campaign"]
  logins:
    editor-a: "google:001"
    viewer-b: "google:002"
  access:
    "google:001": write
    "google:002": read
```

- `teams` と `groups` に登録するのは Google グループの ID です。通常はこの範囲に属する人だけが名簿に入ります。`google.all: true` を指定すると全員と全グループが対象になります。チームになるのは `teams` に指定したグループだけです。
- `logins` の値と `access` のキーにはユーザー ID の先頭に `google:` を付けます。ログインできるのは、`logins` に対応があり、取得した名簿に含まれる人だけです。`access` を省略した人は[閲覧のみ](team.md#閲覧のみと編集可の違い)になります。
- `source: google` のときは `files` や手書きの名簿を混在させず、ユーザーと所属は Google で管理します。

アクセストークンを起動するモードの保存先に置きます。以下は `production` で、環境変数に有効なトークンを設定済みの場合の例です。トークンは Git や `~/kifu.yaml` に書かないでください。

```sh
(
  set -eu
  umask 077
  mkdir -p "$HOME/.kifu/production"
  printf '%s' "${KIFU_GOOGLE_ACCESS_TOKEN:?トークンが必要です}" > "$HOME/.kifu/production/google-access-token"
  chmod 600 "$HOME/.kifu/production/google-access-token"
)
unset KIFU_GOOGLE_ACCESS_TOKEN
kifu --mode prd --web
```

Web の起動ごとに Google から取得します。通信に失敗した場合、対象が 0 人の場合、指定したグループが見つからない場合は、古い名簿での起動を防ぐため処理が中止されます。トークンの自動更新は行われません。有効期限が切れたら次の起動前にファイルの内容を更新してください。

CLI と MCP は外部ネットワークに接続しません。同じモードで Web が取得した `google-cache.json` を利用します。取り込み範囲を変更したときも、先に Web を起動してください。所属や権限の変更は再起動時に反映されます。名簿のキャッシュとトークンはデータベースのバックアップに含まれません。利用をやめたら両方を保存先から削除してください。

## JSON に書き出してから使う

Python 3.9 以降で `bin/kifu-google-directory` を実行します。追加のパッケージは不要です。出力は [JSON 管理モード](team.md#json-でユーザーと所属を管理する) に取り込むか、以下の手順で読み取り専用ファイルとして使えます。

リポジトリのルートで次のコマンドを実行します。Homebrew 版ではスクリプトのパスを `"$(brew --prefix kifu)/libexec/bin/kifu-google-directory"` に置き換えてください。トークンは実行時だけ環境変数 `KIFU_GOOGLE_ACCESS_TOKEN` で渡し、設定ファイルやログには残さないでください。

```sh
mkdir -p -m 700 "$HOME/.kifu/directory"
bin/kifu-google-directory \
  --team 01developers --group 02campaign \
  --output "$HOME/.kifu/directory/google.json"
```

- `--team` を指定するとチーム、`--group` を指定するとグループとして登録されます。それぞれ複数指定できます。同じ ID は片方だけに指定します。
- 通常は指定したグループとそのメンバーだけを保存します。ユーザーとグループの一覧は、アカウント内の全ドメインを対象に取得します。
- `--all` で対象を全員と全グループに広げられます。その場合も `--team` で指定したものだけがチームになります。出力には所属、職種、メールアドレスも含まれます。棋譜の利用者に公開できる範囲を事前に確認してください。

[ログイン設定](team.md#ログインと名簿を設定する)に従ってユーザーを登録し、`~/kifu.yaml` に次の設定を加えて再起動します。ログイン ID と Google の ID は実際の値に合わせてください。

```yaml
auth:
  password: true
directory:
  files: [google.json]
  logins:
    editor-a: "google:001"
    editor-b: "google:002"
```

### 読み込まれる項目

| 棋譜の項目 | Google Workspace から取得する値 |
| --- | --- |
| ユーザー、チーム、グループの ID | Google の `id` に `google:` を付けた値。例は `google:01developers` |
| ニックネーム | `name.displayName`、`name.fullName`、メールアドレスの @ より前の部分の順で、最初に値があるもの |
| メールアドレス | `primaryEmail` |
| 職種 | `organizations[].title` の空欄と重複を除いた一覧 |
| 所属 | [members.list](https://developers.google.com/workspace/admin/directory/reference/rest/v1/members/list) で `includeDerivedMembership=true` を指定し、入れ子のグループ経由も含め、API が返したユーザー ID と名簿の ID が一致するもの |

[users.list](https://developers.google.com/workspace/admin/directory/reference/rest/v1/users/list) で取得できるユーザーのうち、停止中・アーカイブ済み・ゲストのアカウントと、グローバル アドレス一覧で非公開に設定された人は除かれます。組織外のユーザーや、個別のユーザー ID が返らないドメイン全体の所属は展開されません。

## 書き出したファイルを定期的に更新する

定期ジョブから実行する例です。実行環境で毎回新しいトークンを環境変数に設定し、取り込む範囲は初回と同じにします。

```sh
#!/bin/sh
set -eu
: "${KIFU_GOOGLE_ACCESS_TOKEN:?アクセストークンを設定してください}"
exec "$(brew --prefix kifu)/libexec/bin/kifu-google-directory" \
  --team 01developers --group 02campaign \
  --output "$HOME/.kifu/directory/google.json"
```

全ページの取得と書き込みが成功すると、一時ファイルで前回の名簿が置き換わります。ファイルの権限は `0600` です。棋譜を再起動して変更を反映します。

通信エラー、指定したグループの取得漏れ、対象ユーザーが 0 人の場合は、終了コードが 0 以外になり、前回の名簿が残ります。ジョブの失敗を監視し、古い名簿を使い続けないようにしてください。`directory.logins` でログイン ID に割り当てたユーザーが名簿から外れると、次の読み込み後はログインが拒否されます。退職者のアクセスをすぐに止めるときは、更新を待たずに棋譜へのアクセスも停止してください。
