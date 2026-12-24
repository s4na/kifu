# 棋譜 / Kifu

[![CI](https://github.com/s4na/kifu/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/s4na/kifu/actions/workflows/ci.yml)

**目標から日々の作業までを管理するタスク管理アプリです。**

目標をプロジェクトに、プロジェクトをイシューに、イシューを小さな TODO に分けて管理できます。

目標、プロジェクト、イシューの一覧では、[タブごとに表示形式や絞り込みを保存](docs/usage.md#よく使う条件をタブに保存する)できます。

個人でもチームでも、ブラウザ・ターミナル・AI アシスタントから利用できます。

- **[デモを試す（インストール不要）](https://s4na.github.io/kifu/)**
- [Mac で始める](#クイックスタート)
- [ガイド](#ガイド)

![読書アプリの開発タスクを進捗別に並べた「今週のボード」](docs/screenshots/kanban.png)

タイトル、本文、コメントで `:` を入力すると、[Lucide のアイコンを検索して挿入](docs/usage.md#アイコンを入力する)できます。

## クイックスタート

[Homebrew](https://brew.sh/ja/) と Docker が必要です。Mac で Docker を起動し、ターミナルで次のコマンドを実行します。

```sh
brew tap s4na/kifu https://github.com/s4na/kifu.git
brew install s4na/kifu/kifu
kifu --web
```

初回はインターネット接続が必要です。起動するとブラウザで棋譜が開き、タスクは Mac に保存されます。

停止するには、起動したターミナルで **Ctrl+C** を押します。次回は Docker を起動して `kifu --web` を実行します。

## ガイド

- [使い方](docs/usage.md)
- [チームで使う](docs/team.md)
- [起動と設定](docs/setup.md)
- [CLI](docs/cli.md)
- [AI 連携（MCP）](docs/mcp.md)
- [開発ガイド](docs/development.md)

## Go の設計ルール

[内部ライブラリ archlint](backend/internal/archlint/README.md) は、機能間の依存、SQL の配置、使われなくなった例外、declscope の理由、depguard と forbidigo の許可例と禁止例を検査します。Go の標準ライブラリだけで実装し、[棋譜固有のルール](backend/cmd/archlint/policy.go) を分けています。単体で切り出す手順はライブラリの README にあります。

[開発ガイド](docs/development.md) に沿ってフロントエンドをビルドし、`sh backend/lint.sh` を実行すると CI と同じ検査ができます。

## ライセンス

棋譜は [MIT ライセンス](LICENSE) で公開しています。
