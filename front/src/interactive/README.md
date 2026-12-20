# @kifu/interactive

JSON で指定した選択肢や入力欄をブラウザに表示します。描画には標準 DOM を使います。実行時に必要な外部パッケージはありません。

## 使い始める

`npm install ./kifu-interactive-0.2.2.tgz` で手元のパッケージを追加します。次は Vite などで CSS を読み込めるアプリの例です。

```js
import { createSurface, mount } from "@kifu/interactive";
import "@kifu/interactive/style.css";

const ui = createSurface([
  { type: "slider", id: "hours", label: "利用時間", min: 1, max: 8, value: 2 },
  { type: "metric", source: "hours", label: "会議室の料金", factor: 2500, unit: "円" },
]);
const view = mount(document.querySelector("main"), ui, {
  locale: "ja-JP",
  onChange(id, value, values) {
    console.log(id, value, Object.fromEntries(values));
  },
});

ui.setValue("hours", 3);
```

ブラウザで直接使う場合は、パッケージの `dist/` と `style.css` を配信し、ES モジュールとして `dist/index.js` を読み込みます。部品の定義と編集は DOM がない環境でも使えます。

## 生成中から操作する

```js
const ui = createSurface();
const view = mount(document.querySelector("main"), ui);
ui.write('{"type":"choice","id":"size","label":"部屋","options":["小","大"]}\n');
ui.write('{"type":"text","when":["size","大"],');
ui.finish('"text":"プロジェクターを利用できます。"}');
```

1 行分が届くと部品が追加されます。文字列を途中で区切っても、それまでの選択や入力は残ります。`finish()` は改行のない末尾も処理します。完了後やエラー後の追記は拒否されます。新しい回答には別のインスタンスを作ります。

- `ui.values` から入力値のコピーを取得できます。値はすべて文字列です。`onChange` は画面操作で呼ばれます。プログラムからの変更も受け取る場合は `ui.subscribe(fn)` を使い、戻り値の関数で購読を解除します。
- `ui.serialize()` には定義と初期値だけが含まれます。`createSurface(定義文字列)` で同じ画面を開けます。入力を復元する場合は、別に保存した値を `ui.setValue(id, value)` で指定します。
- `view.setDisabled(true)` で操作を止め、`view.destroy()` で表示と購読を解除します。ボタンを差し替える場合は `mount` の `button` に、新しい HTMLButtonElement を返す関数を指定します。
- 質問がすでに画面にある場合は `mount` の `question` に同じ文を渡します。一致する選択欄では質問を読み上げ用のラベルだけに使います。
- [部品の一覧と生成例](protocol.txt)はモデルに渡せます。上限は 64 部品、合計 64 KiB です。HTML やスクリプトは実行されません。通信、保存、権限確認は呼び出し側で実装します。

## 複数の案を比較する

`choice` の直後にその候補を比較する `matrix` を置くと、列見出しで案を選べます。生成中に追加された選択欄は、操作中に位置が変わらないよう表の外に残ります。利用者は重み（0〜5）と評価（1〜5）を変更できます。点数で候補が自動選択されることはありません。

```js
import { createSurface, scoreMatrix } from "@kifu/interactive";

const ui = createSurface([
  { type: "choice", id: "plan", label: "公開方法", options: ["一括", "段階的"] },
  {
    type: "matrix",
    source: "plan",
    rows: [
      {
        id: "risk",
        label: "影響の小ささ",
        weight: 3,
        cells: [
          { score: 1, reason: "全員が対象" },
          { score: null, reason: "対象範囲を確認" },
        ],
      },
    ],
  },
  { type: "checklist", label: "公開前の確認", items: [{ id: "undo", label: "復旧を検証した" }] },
  {
    type: "diff",
    label: "公開設定",
    text: "- rollout: 100\n+ rollout: 10",
    when: ["plan", "段階的"],
  },
]);
ui.setValue("risk", 4);
ui.setValue("risk.1", 5);
ui.setValue("undo", "OK");
const matrix = ui.blocks[1];
if (matrix.type === "matrix") console.log(scoreMatrix(matrix, ui.values)); // { points: [4, 20], max: 20 }
```

行の ID が重み、`行のID.列番号` が評価です。列番号は 0 から始まります。評価の初期値に `null` を指定すると未評価になります。未評価に戻すときは空文字を渡します。重みが 0 の行は除外されます。有効な行に未評価がある案の合計は `null` です。すべての重みが 0 なら満点は 0 で、各案の合計は `null` です。

確認項目の値は空文字（未確認）、`OK`、`NG` のいずれかです。初期値は常に未確認です。差分はテキストとして表示されます。
