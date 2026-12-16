# Google Cloud の構成例

ローカルで棋譜を使う場合、このディレクトリの作業は不要です。小規模なチームが Google Cloud 上で運用する場合を想定した、独立した Terraform 構成です。

**現時点で作成できるのはクラウド基盤です。** 現行の棋譜は SQLite とローカルファイルを使います。Firestore と Cloud Storage への読み書き、クラウド用の設定読み込み、Google ログインは未実装です。現行の Dockerfile から作ったイメージはデプロイしないでください。Cloud Run の[コンテナ内のファイル](https://cloud.google.com/run/docs/container-contract#filesystem)は停止時に失われます。

## 構成と費用

| 用途 | リソース | 既定の設定 |
| --- | --- | --- |
| タスクとユーザーの保存 | [Firestore](https://firebase.google.com/docs/firestore/pricing) | Native モードの `(default)` データベース、削除保護あり |
| 画像の保存 | [Cloud Storage](https://cloud.google.com/storage/pricing) | Standard、公開禁止、バケット単位の権限管理 |
| 設定 | [Secret Manager](https://cloud.google.com/secret-manager/pricing) | 設定の格納先のみ作成。値は Terraform の外で登録 |
| イメージ | [Artifact Registry](https://cloud.google.com/artifact-registry/pricing) | Docker リポジトリ。古いイメージの保管量に注意 |
| 実行 | [Cloud Run](https://cloud.google.com/run/pricing) | `release` 指定時のみ。IAM 認証必須、リクエスト単位の課金、最小 0 台・最大 1 台、1 vCPU、512 MiB |

固定費を抑えるため、常時稼働する DB サーバーやロードバランサーは作りません。無料枠を超えた利用、通信、ログ、バックアップなどで料金が発生する場合があります。最大インスタンス数は料金の上限ではありません。適用前に[予算アラート](https://cloud.google.com/billing/docs/how-to/budgets)を設定してください。

- 米国にデータを置ける場合は既定の `us-central1` で Cloud Storage の常時無料枠を利用できます。`asia-northeast1`（東京）はこの枠の対象外です。データの保管場所は初回適用前に決めてください。
- 実行用サービスアカウントには、対象 DB のデータ操作、対象バケットのオブジェクト操作、設定用シークレットの読み取りだけを許可します。ブラウザから DB やバケットを直接公開する構成は含みません。
- P2P の設定はアプリ側が管理します。Terraform で P2P を有効にしたり、TURN サーバーを起動したりすることはありません。

## 旧ディレクトリからの移行

以前の `infra/` で適用した環境では、同じ state を引き続き使います。ローカルで管理している場合は state をバックアップし、`terraform.tfstate` と使用中の変数ファイルを `infra/gcp/` へ移してください。共有バックエンドの場合は以前と同じ保存先を指定します。移動後に `terraform init` と `terraform plan` を実行し、既存リソースの新規作成や置換が表示された場合は適用を止めて保存先と変数を確認してください。

## ローカル検証

Terraform 1.9 以上の 1.x が必要です。リポジトリのルートから実行します。テストは Google プロバイダーをモックした計画の検証で、認証や課金対象のリソース作成は不要です。

```sh
cd infra/gcp
terraform init -backend=false
terraform fmt -check -recursive
terraform validate
terraform test
```

## 基盤を作成する場合

課金を有効にした専用の Google Cloud プロジェクトを用意してください。既存の `(default)` DB や同名リソースのあるプロジェクトへの追加は想定していません。実行者には API 有効化、各リソースの作成と権限付与、実行用サービスアカウントの作成と利用の権限が必要です。

以降は `infra/gcp/` で実行します。プロジェクト ID は自分の環境の値に置き換えます。

```sh
gcloud auth login
gcloud auth application-default login
export PROJECT_ID="kifu-example"
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com --project="$PROJECT_ID"
cp -n terraform.tfvars.example terraform.tfvars
```

`terraform.tfvars` の `project_id` を上記と同じ値に変更し、`region` を確認します。`release` はコメントのままにします。状態ファイルは既定でローカルに保存されます。紛失しないよう保管し、チームで適用する場合は事前に[共有バックエンド](https://developer.hashicorp.com/terraform/language/backend/gcs)を設定してください。個別の設定、秘密値、state、plan はコミットしないでください。

```sh
terraform init
terraform plan -out=foundation.tfplan
```

対象プロジェクト、リージョン、IAM の付与先を確認してください。意図しない置換や削除があれば適用を中止します。次のコマンドで実際にリソースが作成されます。

```sh
terraform apply foundation.tfplan
terraform output
```

## Cloud Run を追加する場合

クラウド対応版が用意できた時点で行います。コンテナは `PORT` で待ち受け、以下の環境変数を読み取る必要があります。

| 変数 | 用途 |
| --- | --- |
| `GOOGLE_CLOUD_PROJECT` | Google Cloud のプロジェクト ID |
| `KIFU_FIRESTORE_DATABASE` | Firestore のデータベース名 |
| `KIFU_GCS_BUCKET` | 画像の保存先 |
| `KIFU_CONFIG_YAML` | Secret Manager から注入するアプリ設定の内容 |

1. `terraform output -raw image` が返すパスにクラウド対応イメージを push し、ダイジェストを控えます。
2. 設定ファイルはリポジトリの外に置き、以下のように Secret Manager に登録します。作成されたバージョン番号を控えます。

   ```sh
   gcloud secrets versions add "$(terraform output -raw config_secret)" \
     --project="$PROJECT_ID" --data-file="$HOME/kifu-cloud.yaml"
   ```

3. `terraform.tfvars` の `release` にイメージのダイジェストと設定のバージョン番号を指定します。次の計画を確認し、問題がなければ適用します。

   ```sh
   terraform plan -out=release.tfplan
   terraform apply release.tfplan
   terraform output -raw service_url
   ```

Cloud Run を呼び出せるのは IAM で許可された利用者だけです。サービスを一般公開する設定やアプリへのログイン設定は含みません。[認証付きアクセスの確認方法](https://cloud.google.com/run/docs/authenticating/developers)を参照してください。

## 切り戻しと削除

以前のイメージと設定に戻すには、`release` の両方の値を戻してから再度計画・適用します。`release` を省略すると次の適用時に Cloud Run サービスだけが削除されます。保存済みのデータは巻き戻りません。

DB、バケット、シークレットには `prevent_destroy` を指定しています。全体を廃止する際は、データの退避と復元確認を済ませ、削除保護を解除する変更を確認してから個別に削除してください。有効化した API は残ります。
