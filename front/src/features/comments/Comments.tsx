import { IssueText } from "../issues/IssueText";
import type { Comment } from "../../generated/bindings";
import styles from "./Comments.module.css";
import ui from "../../design/components.module.css";
import voice from "../voice/Voice.module.css";
import { createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import { Action } from "../../design/ui";
import { Voice } from "../voice/Voice";

const date = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" });
function Message(props: { titles: ReadonlyMap<number, string>; comment: Comment }) {
  return (
    <div class={styles.message}>
      <time datetime={props.comment.created_at}>
        {date.format(new Date(props.comment.created_at))}
      </time>
      <p>
        <IssueText text={props.comment.body} titles={props.titles} />
      </p>
    </div>
  );
}

export function Comments(props: {
  titles: ReadonlyMap<number, string>;
  initial?: string;
  initialReply?: Comment;
  onReply?: (value: Comment | undefined) => void;
  target?: number;
  itemId: number;
  onDraft?: (value: string) => void;
}) {
  const item_id = props.itemId;
  const [comments, setComments] = createSignal<Comment[]>([]);
  const [reply, setReply] = createSignal<Comment | null>(props.initialReply ?? null);
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(true);
  const [sending, setSending] = createSignal(false);
  let field: HTMLTextAreaElement, list: HTMLDivElement;
  async function load() {
    setLoading(true);
    setError("");
    try {
      setComments((await api.POST("/api/comments", { body: { item_id } }).then(unwrap)).comments);
      if (props.target)
        requestAnimationFrame(() => {
          const hit = list.querySelector<HTMLElement>('[data-comment="' + props.target + '"]');
          hit?.scrollIntoView({ block: "center" });
          hit?.classList.add(styles.match);
        });
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }
  load();
  function choose(root: Comment | null) {
    setReply(root);
    props.onReply?.(root ?? undefined);
    field.focus();
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const body = field.value.trim();
    if (!body || sending() || loading()) return;
    setSending(true);
    setError("");
    try {
      const saved = await api
        .POST("/api/comment", { body: { item_id, thread_id: reply()?.id, body } })
        .then(unwrap);
      setComments((old) => [...old, saved]);
      field.value = "";
      props.onDraft?.("");
      setReply(null);
      props.onReply?.(undefined);
      requestAnimationFrame(() => {
        list
          .querySelector('[data-comment="' + saved.id + '"]')
          ?.scrollIntoView({ block: "nearest" });
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setSending(false);
    }
  }
  return (
    <section class={styles.comments} aria-label="コメント">
      <header>
        <h3>
          コメント <small>{comments().length}</small>
        </h3>
        <Action label="コメントを更新" disabled={sending() || loading()} onClick={load}>
          更新
        </Action>
      </header>
      <div
        class={styles.threads}
        ref={(el) => {
          list = el;
        }}
      >
        {loading() && <p>読み込み中…</p>}
        {!loading() && !comments().length && !error() && <p>まだコメントはありません。</p>}
        <For each={comments().filter((c) => !c.thread_id)}>
          {(root) => (
            <div class={styles.thread} data-comment={root.id}>
              <Message titles={props.titles} comment={root} />
              <div class={styles.replies}>
                <For each={comments().filter((c) => c.thread_id === root.id)}>
                  {(child) => (
                    <div data-comment={child.id}>
                      <Message titles={props.titles} comment={child} />
                    </div>
                  )}
                </For>
              </div>
              <Action disabled={sending()} onClick={() => choose(root)}>
                返信
              </Action>
            </div>
          )}
        </For>
      </div>
      <form onSubmit={submit}>
        {reply() && (
          <div class={styles.replying}>
            <span>返信先 · {reply()?.body}</span>
            <Action disabled={sending()} label="返信をやめる" onClick={() => choose(null)}>
              ×
            </Action>
          </div>
        )}
        <fieldset disabled={sending()}>
          <div class={voice.speechField}>
            <textarea
              aria-label="コメント本文"
              defaultValue={props.initial ?? ""}
              onInput={(e) => props.onDraft?.(e.currentTarget.value)}
              ref={(el) => {
                field = el;
              }}
              rows={3}
              required
              placeholder={reply() ? "返信を入力" : "コメントを入力"}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.isComposing && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <Voice label="コメント" />
          </div>
          <p role="alert">{error()}</p>
          <footer>
            <small>⌘ + Enter</small>
            <button class={ui.primary} disabled={loading()}>
              {sending() ? "投稿中…" : reply() ? "返信を投稿" : "投稿"}
            </button>
          </footer>
        </fieldset>
      </form>
    </section>
  );
}
