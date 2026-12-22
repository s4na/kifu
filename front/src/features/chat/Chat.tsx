import { ChatTurn } from "./ChatTurn";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { Action, Dialog } from "../../design/ui";
import { message } from "../../api/client";
import type { Config } from "../../generated/bindings";
import { Surface } from "../../design/Surface";
import { createSurface, type Values } from "../../interactive/index.ts";
import { RequestForm } from "../reviews/Forms";
import { decisionSummary } from "../reviews/decision";
import { readReply, requestBody } from "./stream";
import { ThreadHistory } from "./ThreadHistory";
import { newThread, threadStore, type Thread } from "./threads";
import styles from "./Chat.module.css";

function createTurn(question: string, reply?: string) {
  const model = createSurface(reply);
  const [status, setStatus] = createSignal(reply === undefined ? "生成中…" : "");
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
  const store = threadStore(props.config);
  const [active, setActive] = createSignal<string>();
  const [saveError, setSaveError] = createSignal("");
  const drafts = new Map<string, string>();
  let thread: Thread | undefined;
  let current: AbortController | undefined;
  let input!: HTMLTextAreaElement;
  let dialog!: HTMLDialogElement;
  const editing = () => busy() || turns().some((turn) => turn.hasEdits());
  onCleanup(() => current?.abort());

  function switchTo(next?: Thread) {
    const restored: Turn[] = [];
    if (next) {
      for (let i = 0; i < next.messages.length; i += 2) {
        restored.push(createTurn(next.messages[i].text, next.messages[i + 1].text));
      }
    }
    current?.abort();
    current = undefined;
    setBusy(false);
    if (input.value) drafts.set(active() ?? "", input.value);
    else drafts.delete(active() ?? "");
    thread = next;
    setActive(next?.id);
    setTurns(restored);
    setNotice("");
    setSaveError("");
    input.value = drafts.get(next?.id ?? "") ?? "";
    requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      if (next) document.getElementById("latest-question")?.scrollIntoView({ block: "start" });
      else input.scrollIntoView({ block: "nearest" });
    });
  }

  async function send(e: SubmitEvent) {
    e.preventDefault();
    const question = input.value.trim();
    if (!question || current) return;
    const conversation = (thread ??= newThread());
    setActive(conversation.id);
    if (!conversation.messages.length) drafts.delete("");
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
        body: requestBody(conversation.messages, question),
        signal: controller.signal,
      });
      const reply = await readReply(response, turn.model);
      if (current !== controller || controller.signal.aborted) return;
      conversation.messages.push(
        { role: "user", text: question },
        { role: "assistant", text: reply },
      );
      turn.setStatus("");
      try {
        await store.save(conversation);
        if (current === controller) setSaveError("");
      } catch {
        if (current === controller)
          setSaveError(
            "この会話を保存できませんでした。必要な内容はページを離れる前にコピーしてください。",
          );
      }
    } catch (err) {
      if (current !== controller) return;
      turn.setStatus(controller.signal.aborted ? "生成を停止しました。" : message(err));
      if (!input.value) input.value = question;
    } finally {
      if (current === controller) {
        current = undefined;
        setBusy(false);
      }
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
        <div class={styles.actions}>
          <ThreadHistory
            active={active()}
            list={store.list}
            open={async (id) => {
              if (id !== active() || saveError()) switchTo(await store.load(id));
            }}
            remove={async (row) => {
              await store.remove(row);
              if (row.id === active()) switchTo();
              drafts.delete(row.id);
            }}
          />
          <Action icon="plus" onClick={() => switchTo()}>
            新規スレッド
          </Action>
        </div>
      </header>
      <div class={styles.thread}>
        <For each={turns()}>
          {(turn) => {
            return (
              <ChatTurn question={turn.question} latest={turns().at(-1) === turn}>
                <Surface
                  model={turn.model}
                  changed={(_id, _value, values) => turn.setValues(values)}
                />
                <div class={styles.tools}>
                  <span role="status">{turn.status()}</span>
                  {!!turn.values().size && (
                    <Action icon="plus" onClick={() => readSelection(turn)}>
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
              </ChatTurn>
            );
          }}
        </For>
      </div>
      <form onSubmit={send} class={styles.composer}>
        <span role="status">{notice()}</span>
        {saveError() && <p role="alert">{saveError()}</p>}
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
          入力とこのスレッドの直近の会話を Codex に送信します。履歴はこのブラウザに保存されます。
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
