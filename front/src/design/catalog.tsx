import { iconText } from "./icons";
import { iconPalette, IconPicker } from "./iconPalette";
import { Surface } from "./Surface";
import { createSurface } from "../interactive/index.ts";
import { pagesDemo } from "../app/route";
import ui from "./components.module.css";
import styles from "./catalog.module.css";
import { watchReload } from "../api/reload";
import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { Action, Check, Dialog, SegmentedControl, Tag, ViewTabs } from "./ui";
const bar = `${ui.bar} ${styles.bar}`;
function Catalog() {
  let dialog!: HTMLDialogElement;
  const [tab, setTab] = createSignal("list"),
    [mode, setMode] = createSignal<"all" | "mine">("all"),
    [checked, setChecked] = createSignal(true);
  const items = [
    { key: "list", title: "すべて" },
    { key: "kanban", title: "進行中" },
    { key: "schedule", title: "今週" },
    { key: "gantt", title: "作業計画" },
  ].map((v) => ({ ...v, mode: v.key }));
  return (
    <main class={styles.catalog}>
      <a href="./">← 棋譜</a>
      <h1>デザインシステム</h1>
      <h2>色</h2>
      <div class={bar}>
        {[
          "paper",
          "canvas",
          "line",
          "muted",
          "ink",
          "slate",
          "slate-bg",
          "focus",
          "warning",
          "success",
          "danger",
        ].map((t) => (
          <div>
            <div class={styles.sample} style={{ background: "var(--" + t + ")" }} />
            <small>{t}</small>
          </div>
        ))}
      </div>
      <h2>文字と余白</h2>
      <p>
        本文、イシュー名、数値は通常の太さ（400）で表示します。ページの見出しや選択中のタブなど、強調する箇所だけ太字（600）にします。
      </p>
      <div class={bar}>
        <h2>見出し</h2>本文 <small>補足 12px</small>
        {[1, 2, 3, 4, 5, 6, 8].map((n) => (
          <div>
            <div class={styles.scale} style={{ width: "var(--s" + n + ")" }} />
            {n * 4}
          </div>
        ))}
      </div>
      <h2>アイコン</h2>
      <p>{iconText(":bug: 不具合　:search: 調査　:rocket: リリース")}</p>
      <div class={styles.picker}>
        <input ref={iconPalette} aria-label="アイコンの入力例" placeholder=": でアイコンを検索" />
        <IconPicker label="入力例" />
      </div>
      <h2>操作</h2>
      <div class={bar}>
        <Action variant="primary" icon="plus" onClick={() => setChecked(true)}>
          追加
        </Action>
        <Action icon="mic" label="音声入力" disabled />
        <Tag name="UI" onClick={() => setTab("kanban")} />
        <Check label="確認" checked={checked()} change={setChecked} />
        確認
      </div>
      <h2>選択欄</h2>
      <SegmentedControl
        label="対象"
        name="scope"
        options={{ all: "すべて", mine: "自分の担当" }}
        value={mode()}
        change={setMode}
      />
      <h2>対話型 UI</h2>
      <Surface
        model={createSurface([
          { type: "choice", id: "plan", label: "公開方法", options: ["一括", "段階的"] },
          {
            type: "matrix",
            source: "plan",
            rows: [
              {
                id: "impact",
                label: "影響の小ささ",
                weight: 3,
                cells: [
                  { score: 1, reason: "全員が対象" },
                  { score: 5, reason: "対象を限定できる" },
                ],
              },
            ],
          },
          {
            type: "diff",
            label: "公開設定",
            text: "- rollout: 100\n+ rollout: 10",
            when: ["plan", "段階的"],
          },
          {
            type: "checklist",
            label: "公開条件",
            items: [{ id: "undo", label: "切り戻しを検証した" }],
          },
          { type: "slider", id: "size", label: "人数", min: 1, max: 10, value: 2 },
          { type: "metric", source: "size", label: "合計工数", factor: 6, unit: "時間" },
        ])}
      />
      <h2>ダイアログ</h2>
      <Action onClick={() => dialog.showModal()}>ダイアログを開く</Action>
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="使用例"
      >
        <p>外側をクリックするか、Esc キーを押すと閉じます。</p>
      </Dialog>
      <h2>ビュー</h2>
      <Tabs value={tab()} onValueChange={setTab}>
        <ViewTabs group="design" items={items} selected={tab()} mode={tab()} />
        {items.map((i) => (
          <TabsPanel value={i.key}>{i.title}</TabsPanel>
        ))}
      </Tabs>
    </main>
  );
}
render(() => <Catalog />, document.getElementById("catalog")!);

if (!pagesDemo) watchReload();
