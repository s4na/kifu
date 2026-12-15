import { createSignal, For } from "solid-js";
import { api } from "./api";
import { Action } from "./design/ui";
import { Voice } from "./voice";
import "./comments.css";

const date = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" });
function Message(props) {
  return (
    <div class="message">
      <time datetime={props.comment.created_at}>
        {date.format(new Date(props.comment.created_at))}
      </time>
      <p>{props.comment.body}</p>
    </div>
  );
}

export function Comments(props) {
  const item_id = props.itemId;
  const [comments, setComments] = createSignal([]);
  const [reply, setReply] = createSignal(null);
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(true);
  const [sending, setSending] = createSignal(false);
  let field, list;
  async function load() {
    setLoading(true);
    setError("");
    try {
      setComments((await api("comments", { item_id })).comments);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  load();
  function choose(root) {
    setReply(root);
    field.focus();
  }
  async function submit(e) {
    e.preventDefault();
    const body = field.value.trim();
    if (!body || sending() || loading()) return;
    setSending(true);
    setError("");
    try {
      const saved = await api("comment", { item_id, thread_id: reply()?.id, body });
      setComments((old) => [...old, saved]);
      field.value = "";
      setReply(null);
      requestAnimationFrame(() => {
        list
          .querySelector('[data-comment="' + saved.id + '"]')
          ?.scrollIntoView({ block: "nearest" });
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }
  return (
    <section class="comments" aria-label="コメント">
      <header>
        <h3>
          コメント <small>{comments().length}</small>
        </h3>
        <Action label="コメントを更新" disabled={sending() || loading()} onClick={load}>
          更新
        </Action>
      </header>
      <div
        class="threads"
        ref={(el) => {
          list = el;
        }}
      >
        {loading() && <p>読み込み中…</p>}
        {!loading() && !comments().length && !error() && <p>まだコメントはありません。</p>}
        <For each={comments().filter((c) => !c.thread_id)}>
          {(root) => (
            <div class="thread" data-comment={root.id}>
              <Message comment={root} />
              <div class="replies">
                <For each={comments().filter((c) => c.thread_id === root.id)}>
                  {(child) => (
                    <div data-comment={child.id}>
                      <Message comment={child} />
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
          <div class="replying">
            <span>返信先 · {reply().body}</span>
            <Action disabled={sending()} label="返信をやめる" onClick={() => choose(null)}>
              ×
            </Action>
          </div>
        )}
        <fieldset disabled={sending()}>
          <div class="speech-field">
            <textarea
              aria-label="コメント本文"
              ref={(el) => {
                field = el;
              }}
              rows={3}
              required
              placeholder={reply() ? "返信を入力" : "コメントを入力"}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.isComposing && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  e.currentTarget.form.requestSubmit();
                }
              }}
            />
            <Voice label="コメント" />
          </div>
          <p role="alert">{error()}</p>
          <footer>
            <small>⌘ + Enter</small>
            <button class="primary" disabled={loading()}>
              {sending() ? "投稿中…" : reply() ? "返信を投稿" : "投稿"}
            </button>
          </footer>
        </fieldset>
      </form>
    </section>
  );
}
