import { iconText } from "../../design/icons";
import { iconPalette, IconPicker } from "../../design/iconPalette";
import { IssueText } from "../issues/IssueText";
import { searchKey } from "../people/search";
import { Profile } from "../people/Profile";
import { mentionTargets, mentionParts, mentionQuery, readDraft, withRecipients } from "./mentions";
import type { Comment, Config } from "../../generated/bindings";
import styles from "./Comments.module.css";
import voice from "../voice/Voice.module.css";
import { createSignal, createMemo, For, untrack } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import { highlight } from "../../design/motion";
import { Action } from "../../design/ui";
import { Voice } from "../voice/Voice";

const date = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" });
function Message(props: {
  targets: ReturnType<typeof mentionTargets>;
  titles: ReadonlyMap<number, string>;
  comment: Comment;
}) {
  return (
    <div class={styles.message}>
      {props.comment.author_id && <Profile id={props.comment.author_id} />}{" "}
      <time datetime={props.comment.created_at}>
        {date.format(new Date(props.comment.created_at))}
      </time>
      <p>
        {mentionParts(props.comment.body, props.targets).map((part) =>
          typeof part === "string" ? (
            <IssueText text={part} titles={props.titles} />
          ) : (
            <span class={styles.mention}>@{part.user ? <Profile id={part.id} /> : part.name}</span>
          ),
        )}
      </p>
    </div>
  );
}

export function Comments(props: {
  onDataChange: import("../../app/workspace").Workspace["onDataChange"];
  config: Config;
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
  const targets = createMemo(() => mentionTargets(props.config.directory));
  const draft = untrack(() => readDraft(props.initial ?? "", targets()));
  const [recipients, setRecipients] = createSignal<string[]>(draft.tokens);
  const [query, setQuery] = createSignal<ReturnType<typeof mentionQuery>>(null);
  const [active, setActive] = createSignal(0);
  const results = createMemo(() => {
    const term = query()?.term;
    if (term === undefined) return [];
    return [...targets()]
      .filter(
        ([token, t]) =>
          !recipients().includes(token) &&
          [t.name, t.detail, t.id].some((s) => searchKey(s).includes(term)),
      )
      .slice(0, 10);
  });
  function input() {
    props.onDraft?.(withRecipients(recipients(), field.value));
    if (!props.config.me || !targets().size) return;
    setActive(0);
    setQuery(mentionQuery(field.value, field.selectionStart));
  }
  function updateRecipients(tokens: string[]) {
    setRecipients(tokens);
    setQuery(null);
    props.onDraft?.(withRecipients(tokens, field.value));
    field.focus();
  }
  function add(token: string) {
    const match = query();
    if (!match) return;
    field.setRangeText("", match.start, match.end, "end");
    updateRecipients([...recipients(), token]);
  }
  function keydown(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return;
    const items = results();
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      field.form?.requestSubmit();
    } else if (query() && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setQuery(null);
    } else if (items.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const next = (active() + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      setActive(next);
      document.getElementById("mention-" + next)?.scrollIntoView({ block: "nearest" });
    } else if (items.length && e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      add(items[active()][0]);
    } else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) setQuery(null);
  }
  const fetchComments = () => api.POST("/api/comments", { body: { item_id } }).then(unwrap);
  let revision = 0;
  props.onDataChange(async () => {
    if (sending() || loading()) return;
    const current = revision;
    const result = await fetchComments();
    if (current !== revision) return;
    setComments(result.comments);
    return true;
  });
  async function load() {
    revision++;
    setLoading(true);
    setError("");
    try {
      setComments((await fetchComments()).comments);
      if (props.target)
        requestAnimationFrame(() => {
          const hit = list.querySelector<HTMLElement>('[data-comment="' + props.target + '"]');
          hit?.scrollIntoView({ block: "center" });
          hit?.classList.add(styles.match);
          highlight(hit);
        });
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }
  queueMicrotask(() => void load());
  function choose(root: Comment | null) {
    setReply(root);
    props.onReply?.(root ?? undefined);
    field.focus();
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!field.value.trim() || sending() || loading()) return;
    if (recipients().some((token) => !targets().has(token))) {
      setError("削除された宛先を外してから投稿してください。");
      return;
    }
    const body = withRecipients(recipients(), field.value.trim());
    revision++;
    setSending(true);
    setError("");
    try {
      const saved = await api
        .POST("/api/comment", { body: { item_id, thread_id: reply()?.id, body } })
        .then(unwrap);
      setComments((old) => [...old, saved]);
      field.value = "";
      setRecipients([]);
      setQuery(null);
      props.onDraft?.("");
      setReply(null);
      props.onReply?.(undefined);
      requestAnimationFrame(() => {
        const posted = list.querySelector('[data-comment="' + saved.id + '"]');
        posted?.scrollIntoView({ block: "nearest" });
        highlight(posted);
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setSending(false);
    }
  }
  function Composer() {
    return (
      <form onSubmit={submit}>
        {reply() && (
          <div class={styles.replying} data-reveal="">
            <span>
              返信先 ·{" "}
              {iconText(
                mentionParts(reply()?.body ?? "", targets())
                  .map((p) => (typeof p === "string" ? p : "@" + p.name))
                  .join(""),
              )}
            </span>
            <Action disabled={sending()} label="返信をやめる" onClick={() => choose(null)}>
              ×
            </Action>
          </div>
        )}
        <fieldset disabled={sending()}>
          {recipients().length > 0 && (
            <div class={styles.recipients}>
              {recipients().map((token) => {
                const target = targets().get(token) ?? { name: "削除された宛先", detail: token };
                return (
                  <Action
                    type="button"
                    aria-label={target.name + " を宛先から外す"}
                    title={target.detail}
                    onClick={() => updateRecipients(recipients().filter((t) => t !== token))}
                  >
                    @{target.name} ×
                  </Action>
                );
              })}
            </div>
          )}
          <div class={voice.speechField}>
            {!!results().length && (
              <div
                class={styles.menu}
                id="mention-list"
                role="listbox"
                aria-label="メンションの候補"
              >
                {results().map(([token, target], i) => (
                  <div
                    role="option"
                    id={"mention-" + i}
                    aria-selected={active() === i ? "true" : "false"}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => add(token)}
                  >
                    {target.name} <small>{target.detail}</small>
                  </div>
                ))}
              </div>
            )}
            <textarea
              aria-label="コメント本文"
              defaultValue={draft.body}
              aria-controls={results().length ? "mention-list" : undefined}
              aria-activedescendant={results().length ? "mention-" + active() : undefined}
              onInput={input}
              onBlur={() => setQuery(null)}
              onClick={() => setQuery(null)}
              ref={(el) => {
                field = el;
                iconPalette(el);
              }}
              rows={3}
              required
              placeholder={reply() ? "返信を入力" : "コメントを入力"}
              onKeyDown={keydown}
            />
            <IconPicker label="コメント" />
            <Voice label="コメント" />
          </div>
          {query() && !results().length && (
            <small role="status">候補がありません。宛先は追加されません。</small>
          )}
          <p role="alert">{error()}</p>
          <footer>
            {props.config.me && !!targets().size && (
              <Action
                label="メンションを追加"
                onClick={() => {
                  field.focus();
                  const start = field.selectionStart;
                  field.setRangeText(
                    start && !/\s/.test(field.value[start - 1]) ? " @" : "@",
                    start,
                    start,
                    "end",
                  );
                  input();
                }}
              >
                @
              </Action>
            )}
            <small>⌘ + Enter</small>
            <Action type="submit" variant="primary" disabled={loading()}>
              {sending() ? "投稿中…" : reply() ? "返信を投稿" : "投稿"}
            </Action>
          </footer>
        </fieldset>
      </form>
    );
  }
  return (
    <section class={styles.comments} aria-label="コメント">
      <header>
        <h3>コメント</h3>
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
              <Message targets={targets()} titles={props.titles} comment={root} />
              <div class={styles.replies}>
                <For each={comments().filter((c) => c.thread_id === root.id)}>
                  {(child) => (
                    <div data-comment={child.id}>
                      <Message targets={targets()} titles={props.titles} comment={child} />
                    </div>
                  )}
                </For>
              </div>
              {!props.config.read_only && (
                <Action disabled={sending()} onClick={() => choose(root)}>
                  返信
                </Action>
              )}
            </div>
          )}
        </For>
      </div>
      {props.config.read_only ? <p role="alert">{error()}</p> : <Composer />}
    </section>
  );
}
