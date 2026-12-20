import { createSignal, For, onCleanup, Show } from "solid-js";
import { Action, Dialog } from "../../design/ui";
import { guardChanges } from "../../app/navigation";
import { message } from "../../api/client";
import type { Config } from "../../generated/bindings";
import { Surface, type Values } from "../../interactive/Surface";
import type { Block } from "../../interactive/blocks";
import { RequestForm } from "../reviews/Forms";
import { readReply, requestBody, type Message } from "./stream";
import styles from "./Chat.module.css";

function createTurn(question: string) {
  const [blocks, setBlocks] = createSignal<Block[]>([]);
  const [status, setStatus] = createSignal("生成中…");
  const [values, setValues] = createSignal<Values>(new Map());
  return {
    question,
    blocks,
    values,
    setValues,
    hasNote: () => blocks().some((b) => b.type === "input" && !!values().get(b.id)?.trim()),
    status,
    setStatus,
    append: (items: Block[]) => setBlocks((prev) => [...prev, ...items]),
  };
}
type Turn = ReturnType<typeof createTurn>;
const serialize = (turn: Turn) =>
  turn
    .blocks()
    .map((b) => JSON.stringify(b))
    .join("\n");

export function Chat(props: { config: Config; changed: () => void }) {
  const [turns, setTurns] = createSignal<Turn[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [notice, setNotice] = createSignal("");
  const [review, setReview] = createSignal<Turn>();
  const history: Message[] = [];
  let current: AbortController | undefined;
  let input!: HTMLTextAreaElement;
  let dialog!: HTMLDialogElement;
  const editing = () => busy() || turns().some((turn) => turn.hasNote());
  guardChanges(() => editing() || !!input.value.trim() || !!review());
  onCleanup(() => current?.abort());

  async function send(e: SubmitEvent) {
    e.preventDefault();
    const question = input.value.trim();
    if (!question || current) return;
    const controller = new AbortController();
    current = controller;
    setBusy(true);
    setNotice("");
    input.value = "";
    const turn = createTurn(question);
    setTurns((prev) => [...prev, turn]);
    requestAnimationFrame(() =>
      document.getElementById("latest-question")?.scrollIntoView({ block: "nearest" }),
    );
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestBody(history, question),
        signal: controller.signal,
      });
      const reply = await readReply(response, turn.append);
      history.push({ role: "user", text: question }, { role: "assistant", text: reply });
      turn.setStatus("");
    } catch (err) {
      turn.setStatus(controller.signal.aborted ? "生成を停止しました。" : message(err));
      if (!input.value) input.value = question;
    } finally {
      current = undefined;
      setBusy(false);
    }
  }
  function readSelection(turn: Turn, values: Values) {
    const lines = [];
    for (const field of turn.blocks()) {
      if (!("id" in field)) continue;
      const value = values.get(field.id) ?? (field.type === "slider" ? String(field.value) : "");
      if (value) lines.push(field.label + "：" + value);
    }
    if (!lines.length) return;
    input.value = [input.value.trim(), ...lines].filter(Boolean).join("\n") + "\n";
    input.focus();
  }
  return (
    <main class={styles.chat} data-mode="chat" data-edited={editing() ? "" : undefined}>
      <header>
        <h2>チャット</h2>
        {!!turns().length && (
          <Action
            disabled={busy()}
            onClick={() => {
              history.length = 0;
              setTurns([]);
              setNotice("");
              input.value = "";
              input.focus();
            }}
          >
            新しいチャット
          </Action>
        )}
      </header>
      <div class={styles.thread}>
        <For
          each={turns()}
          fallback={
            <div class={styles.welcome}>
              <h2>何を一緒に考えますか？</h2>
              <p>回答の途中から、選択肢やスライダーを操作できます。</p>
              {[
                "リリース方法を2案で比較して、選べるようにして",
                "人数を変えて、1人6時間で作業できる合計時間を試算したい",
              ].map((example) => (
                <Action
                  onClick={() => {
                    input.value = example;
                    input.focus();
                  }}
                >
                  {example}
                </Action>
              ))}
            </div>
          }
        >
          {(turn) => {
            return (
              <article>
                <p
                  class={styles.question}
                  id={turns().at(-1) === turn ? "latest-question" : undefined}
                >
                  {turn.question}
                </p>
                <Surface blocks={turn.blocks()} changed={turn.setValues} />
                <div class={styles.tools}>
                  <span role="status">{turn.status()}</span>
                  {!!turn.values().size && (
                    <Action onClick={() => readSelection(turn, turn.values())}>
                      選択・入力をメッセージに追加
                    </Action>
                  )}
                  {!turn.status() && (
                    <Action
                      icon="review"
                      onClick={() => {
                        setReview(turn);
                        dialog.showModal();
                      }}
                    >
                      確認事項に使う
                    </Action>
                  )}
                </div>
              </article>
            );
          }}
        </For>
      </div>
      <form onSubmit={send} class={styles.composer}>
        <span role="status">{notice()}</span>
        <div>
          <textarea
            ref={(el) => {
              input = el;
            }}
            rows={2}
            required
            aria-label="メッセージ"
            placeholder="メッセージを入力"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {busy() ? (
            <Action onClick={() => current?.abort()}>停止</Action>
          ) : (
            <Action type="submit" variant="primary">
              送信
            </Action>
          )}
        </div>
        <small>
          送信すると、入力内容とこの会話の直近の履歴が Codex
          に送られます。ページを離れると会話は消えます。
        </small>
      </form>
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="確認事項を追加"
        class={styles.review}
        onDismiss={() => {
          if (!dialog.querySelector('form[aria-busy="true"]')) dialog.close();
        }}
        onClose={() => setReview(undefined)}
      >
        <Show when={review()} keyed>
          {(turn) => {
            const choice = turn.blocks().find((b) => b.type === "choice");
            return (
              <RequestForm
                config={props.config}
                title={() => ""}
                platforms={props.config.review_platforms ?? []}
                issueId={0}
                material={{
                  body: serialize(turn),
                  options: choice?.options,
                  question: choice?.label ?? "",
                }}
                cancel={() => dialog.close()}
                changed={() => setNotice("")}
                saved={() => {
                  dialog.close();
                  setNotice("未確認に追加しました。");
                  props.changed();
                }}
              />
            );
          }}
        </Show>
      </Dialog>
    </main>
  );
}
