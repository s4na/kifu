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
import { CatalogViews } from "./catalogViews";
import { ChatTurn } from "../features/chat/ChatTurn";
import chat from "../features/chat/Chat.module.css";
import { Action, Check, Dialog, SegmentedControl, Icon, iconNames, StatusDot } from "./ui";
const bar = `${ui.bar} ${styles.bar}`;
function Catalog() {
  let dialog!: HTMLDialogElement;
  const [mode, setMode] = createSignal<"all" | "mine">("all"),
    [checked, setChecked] = createSignal(true);
  return (
    <main class={styles.catalog}>
      <a href="./">← 棋譜</a>
      <h1>デザインシステム</h1>
      <nav aria-label="デザインシステムの目次">
        <a href="#views">ビュー</a>
        <a href="#editor">編集・共有</a>
        <a href="#calendar">カレンダー</a>
        <a href="#tokens">色・文字・余白</a>
        <a href="#icons">アイコン</a>
        <a href="#controls">操作</a>
        <a href="#chat">チャット</a>
        <a href="#dialog">ダイアログ</a>
      </nav>
      <CatalogViews />
      <h2 id="tokens">色</h2>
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
          "hover",
          "control",
          "secondary",
          "subtle",
          "overdue",
          "closed-bg",
          "closed-text",
          "closed-border",
          "open-bg",
          "open-text",
          "open-border",
          "tag-text",
          "todo-checked",
          "todo-complete",
        ].map((t) => (
          <div>
            <div class={styles.sample} style={{ background: "var(--" + t + ")" }} />
            <small>{t}</small>
          </div>
        ))}
      </div>
      <h2>文字と余白</h2>
      <p>
        本文は通常の太さ（400）で表示します。ページの見出しや選択中のタブなど、強調する箇所だけ太字（600）にします。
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
      <h2 id="icons">アイコン</h2>
      <div class={styles.icons}>
        {iconNames.map((name) => (
          <div>
            <Icon name={name} />
            <small>{name}</small>
          </div>
        ))}
      </div>
      <p>{iconText(":bug: 不具合　:search: 調査　:rocket: リリース")}</p>
      <div class={styles.picker}>
        <input ref={iconPalette} aria-label="アイコンの入力例" placeholder=": でアイコンを検索" />
        <IconPicker label="入力例" />
      </div>
      <h2 id="controls">操作</h2>
      <div class={bar}>
        <Action variant="primary" icon="plus" onClick={() => setChecked(true)}>
          追加
        </Action>
        <Action icon="mic" label="音声入力" disabled />
        <StatusDot label="未確認" />
        未確認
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
      <h2 id="chat">チャットと対話型 UI</h2>
      <div class={chat.thread}>
        <ChatTurn question="公開方法を比較して、必要な工数を見積もってください。">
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
        </ChatTurn>
      </div>
      <h2 id="dialog">ダイアログ</h2>
      <Action onClick={() => dialog.showModal()}>ダイアログを開く</Action>
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="使用例"
      >
        <p>外側をクリックするか、Esc キーを押すと閉じます。</p>
      </Dialog>
    </main>
  );
}
render(() => <Catalog />, document.getElementById("catalog")!);

if (!pagesDemo) watchReload();
