# @kifu/interactive

JSON で指定した選択肢や入力欄をブラウザに表示します。描画には標準 DOM を使います。実行時に必要な外部パッケージはありません。

## 使い始める

`npm install ./kifu-interactive-0.1.0.tgz` で手元のパッケージを追加します。次は Vite などで CSS を読み込めるアプリの例です。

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
- [部品の一覧と生成例](protocol.txt)はモデルに渡せます。上限は 64 部品、合計 64 KiB です。HTML やスクリプトは実行されません。通信、保存、権限確認は呼び出し側で実装します。
