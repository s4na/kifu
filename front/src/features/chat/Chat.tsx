import { createSignal, For, onCleanup, Show } from "solid-js";
import { Action, Dialog } from "../../design/ui";
import { guardChanges } from "../../app/navigation";
import { message } from "../../api/client";
import type { Config } from "../../generated/bindings";
import { Surface } from "../../design/Surface";
import { createSurface, type Values } from "../../interactive/index.ts";
import { RequestForm } from "../reviews/Forms";
import { decisionSummary } from "../reviews/decision";
import { readReply, requestBody, type Message } from "./stream";
import styles from "./Chat.module.css";

function createTurn(question: string) {
  const model = createSurface();
  const [status, setStatus] = createSignal("生成中…");
  const [values, setValues] = createSignal<Values>(new Map());
  return {
    question,
    model,
    values,
    setValues,
    hasEdits: () => {
      const edits = values();
      return model.blocks.some(
        (b) =>
          (b.type === "input" && !!edits.get(b.id)?.trim()) ||
          ((b.type === "matrix" || b.type === "checklist") && edits.size > 0),
      );
    },
    status,
    setStatus,
  };
}
type Turn = ReturnType<typeof createTurn>;

export function Chat(props: { config: Config; changed: () => void }) {
  const [turns, setTurns] = createSignal<Turn[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [notice, setNotice] = createSignal("");
  const [review, setReview] = createSignal<Turn>();
  const history: Message[] = [];
  let current: AbortController | undefined;
  let input!: HTMLTextAreaElement;
  let dialog!: HTMLDialogElement;
  const editing = () => busy() || turns().some((turn) => turn.hasEdits());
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
      const reply = await readReply(response, turn.model);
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
  function readSelection(turn: Turn) {
    const values = turn.model.values;
    const lines = [];
    for (const field of turn.model.blocks) {
      if (!("id" in field)) continue;
      const value = values.get(field.id);
      if (value) lines.push(field.label + "：" + value);
    }
    const summary = decisionSummary(turn.model.blocks, values);
    if (summary) lines.push(summary);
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
            icon="plus"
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
              <p>回答の途中から、案を選んだり条件を変えたりできます。</p>
              {[
                [
                  "kanban",
                  "公開方法を比較する",
                  "一括公開と段階公開を、作業量と影響範囲で比較したい",
                ],
                [
                  "review",
                  "DB移行前の準備を確認する",
                  "DB移行前に、互換性と復元手順をチェックリストで確認したい",
                ],
                [
                  "schedule",
                  "人数ごとの作業時間を試算する",
                  "人数を変えて、1人6時間で作業できる合計時間を試算したい",
                ],
              ].map(([icon, label, example]) => (
                <Action
                  icon={icon}
                  onClick={() => {
                    input.value = example;
                    input.focus();
                  }}
                >
                  {label}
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
                <Surface
                  model={turn.model}
                  changed={(_id, _value, values) => turn.setValues(values)}
                />
                <div class={styles.tools}>
                  <span
                    role="status"
                    data-generating={turn.status() === "生成中…" ? "" : undefined}
                  >
                    {turn.status()}
                  </span>
                  {!!turn.values().size && (
                    <Action icon="plus" onClick={() => readSelection(turn)}>
                      選択・入力をメッセージに追加
                    </Action>
                  )}
                  {!turn.status() && (
                    <Action
                      class={styles.share}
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
        <small>入力と直近の会話が Codex に送られます。ページを離れると会話は消えます。</small>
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
            const choice = turn.model.blocks.find((b) => b.type === "choice");
            return (
              <RequestForm
                config={props.config}
                title={() => ""}
                platforms={props.config.review_platforms ?? []}
                issueId={0}
                material={{
                  body: turn.model.serialize(),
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
