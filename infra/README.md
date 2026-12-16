# クラウド別の構成

ローカルで棋譜を使う場合、クラウドの設定は不要です。

| クラウド | 対応状況 |
| --- | --- |
| [Google Cloud](gcp/README.md) | Terraform で基盤を作成できます。アプリの Firestore・Cloud Storage 対応は未実装です。 |
| [AWS](aws/README.md) | 設計案のみ |
| [Cloudflare](cloudflare/README.md) | 設計案のみ |

Terraform はクラウドごとにディレクトリと state を分けます。以前 `infra/` で Google Cloud の基盤を作成した場合は、[移行手順](gcp/README.md#旧ディレクトリからの移行)を先に確認してください。
