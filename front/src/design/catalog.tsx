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
import { ThreadHistory } from "../features/chat/ThreadHistory";
import { ChatTurn } from "../features/chat/ChatTurn";
import chat from "../features/chat/Chat.module.css";
import {
  Action,
  Check,
  CountProgress,
  Dialog,
  SegmentedControl,
  Icon,
  iconNames,
  StatusDot,
} from "./ui";
const bar = `${ui.bar} ${styles.bar}`;
function Catalog() {
  let dialog!: HTMLDialogElement;
  const examples = [
    "公開方法を比較して、必要な工数を見積もってください。",
    "段階的に公開する場合の確認点と工数を教えてください。",
  ].map((title, index) => ({
    id: String(index),
    title,
    count: 1,
    updated: Date.now() - index * 86400000,
  }));
  const [threads, setThreads] = createSignal(examples);
  const [question, setQuestion] = createSignal(examples[0]);
  const [mode, setMode] = createSignal<"all" | "mine">("all"),
    [checked, setChecked] = createSignal(true);
  return (
    <main class={styles.catalog}>
      <h1>デザインシステム</h1>
      <nav aria-label="デザインシステムの目次">
        <a href="./">← 棋譜</a>
        <div>
          <strong>基本</strong>
          <a href="#tokens">色</a>
          <a href="#type">文字と余白</a>
          <a href="#icons">アイコン</a>
        </div>
        <div>
          <strong>操作</strong>
          <a href="#controls">ボタン・選択</a>
          <a href="#progress">進捗</a>
          <a href="#dialog">ダイアログ</a>
          <a href="#editor">編集と共有</a>
        </div>
        <div>
          <strong>画面例</strong>
          <a href="#views">ビュー</a>
          <a href="#calendar">カレンダー</a>
          <a href="#chat">チャット</a>
        </div>
      </nav>
      <div class={styles.content}>
        <h2 id="tokens">色</h2>
        {[
          { label: "背景と境界線", colors: ["paper", "canvas", "hover", "line", "control"] },
          {
            label: "文字",
            colors: [
              "ink",
              "secondary",
              "muted",
              "subtle",
              "tag-text",
              "todo-checked",
              "todo-complete",
            ],
          },
          {
            label: "操作と状態",
            colors: ["focus", "slate", "slate-bg", "success", "warning", "overdue", "danger"],
          },
          {
            label: "営業日と休業日",
            colors: [
              "open-bg",
              "open-border",
              "open-text",
              "closed-bg",
              "closed-border",
              "closed-text",
            ],
          },
        ].map((group) => (
          <div class={styles.palette}>
            <h3>{group.label}</h3>
            <div class={styles.swatches}>
              {group.colors.map((t) => (
                <div>
                  <div class={styles.sample} style={{ background: "var(--" + t + ")" }} />
                  <small>{t}</small>
                </div>
              ))}
            </div>
          </div>
        ))}
        <h2 id="type">文字と余白</h2>
        <p>
          本文は通常の太さ（400）で表示します。ページの見出しや選択中のタブなど、強調する箇所だけ太字（600）にします。
        </p>
        <div class={bar}>
          <span class={styles.heading}>見出し 21px</span>本文 14px <small>補足 12px</small>
        </div>
        <div class={bar}>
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
        <h2 id="controls">ボタンと選択欄</h2>
        <div class={bar}>
          <Action variant="primary" icon="plus" onClick={() => setChecked(true)}>
            追加
          </Action>
          <Action icon="mic" label="音声入力" disabled />
          <span class={ui.bar}>
            <StatusDot label="未確認" />
            未確認
          </span>
          <span class={ui.bar}>
            <Check label="確認" checked={checked()} change={setChecked} />
            確認
          </span>
        </div>
        <div class={styles.selection}>
          <SegmentedControl
            label="対象"
            name="scope"
            options={{ all: "すべて", mine: "自分の担当" }}
            value={mode()}
            change={setMode}
          />
        </div>
        <h2 id="progress">進捗</h2>
        <div class={styles.examples}>
          <div>
            <h3>件数と完了率</h3>
            <CountProgress label="公開準備" done={3} total={5} />
          </div>
          <div>
            <h3>チェックリスト</h3>
            <CountProgress label="公開条件の確認" done={2} total={2} layout="inline" />
          </div>
          <div>
            <h3>一覧</h3>
            <CountProgress label="文言の確認" done={1} total={4} layout="compact" />
          </div>
          <div>
            <h3>項目がない場合</h3>
            <CountProgress label="レビュー" done={0} total={0} empty="未登録" />
          </div>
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
        <CatalogViews />
        <h2 id="chat">チャットと対話型 UI</h2>
        <ThreadHistory
          active={question().id}
          list={async () => threads()}
          open={async (id) => {
            setQuestion(examples.find((row) => row.id === id)!);
          }}
          remove={async (row) => {
            setThreads((prev) => prev.filter((t) => t.id !== row.id));
          }}
        />
        <div class={chat.thread}>
          <ChatTurn question={question().title}>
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
      </div>
    </main>
  );
}
render(() => <Catalog />, document.getElementById("catalog")!);

if (!pagesDemo) watchReload();
