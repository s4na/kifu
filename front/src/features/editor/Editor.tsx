import { QueryField } from "../selection/QueryField";
import { ItemPicker } from "../selection/ItemPicker";
import { Period } from "../sprints/Period";
import ui from "../../design/components.module.css";
import voice from "../voice/Voice.module.css";
import { Comments } from "../comments/Comments";
import { command } from "../voice/commands";
import { Voice } from "../voice/Voice";
import { Input } from "@ui-sdk/solid/input";
import { useDrafts } from "./drafts";
import { Body } from "../body/Body";
import { createAttachments } from "../body/attachments";
import { createSignal, For, onCleanup } from "solid-js";
import { options, kinds, modes, statuses } from "../../app/items";
import type { Todo } from "../../generated/bindings";
import styles from "./Editor.module.css";
import type { Draft, Workspace } from "../../app/workspace";
const bar = `${ui.bar} ${styles.bar}`;
function timestamp(value?: string) {
  return value ? <time datetime={value}>{new Date(value).toLocaleString("ja-JP")}</time> : "不明";
}

function onBackdrop(e: MouseEvent & { currentTarget: HTMLDialogElement }) {
  if (e.target !== e.currentTarget) return false;
  const rect = e.currentTarget.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX >= rect.right ||
    e.clientY < rect.top ||
    e.clientY >= rect.bottom
  );
}

export function EditorDialog(props: { workspace: Workspace }) {
  const { draft, editorClosed, bindEditor } = props.workspace;
  let startedOutside = false;
  let discard: () => void = () => {};
  let hasChanges = () => false;
  return (
    <dialog
      onPointerDown={(e) => {
        startedOutside = draft()?.kind === "issue" && onBackdrop(e);
      }}
      onClick={(e) => {
        const dismiss = startedOutside && onBackdrop(e);
        startedOutside = false;
        if (
          dismiss &&
          (!hasChanges() || window.confirm("保存していない変更やコメントを破棄して閉じますか？"))
        ) {
          discard();
          props.workspace.closeEditor();
        }
      }}
      ref={bindEditor}
      class={styles.editor}
      aria-label="項目を編集"
      onClose={() => {
        startedOutside = false;
        hasChanges = () => false;
        editorClosed();
      }}
    >
      {draft() && (
        <Editor
          bindChanges={(check, clear) => {
            discard = clear;
            hasChanges = check;
          }}
          item={draft()!}
          workspace={props.workspace}
        />
      )}
    </dialog>
  );
}
function Editor(props: {
  item: Draft;
  workspace: Workspace;
  bindChanges: (check: () => boolean, clear: () => void) => void;
}) {
  const { closeEditor, error, mutate, all } = props.workspace;
  let todoEditor: HTMLFieldSetElement;
  const i = props.item;
  const [copied, setCopied] = createSignal(false);
  async function copyLink() {
    const link = location.origin + "/?issue=" + i.id;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt("イシューへのリンク", link);
    }
  }
  const [todos, setTodos] = createSignal<Todo[]>((i.todos ?? []).map((todo) => ({ ...todo })));
  const current = all().find((row) => row.id === i.id);
  let dirty =
    i.kind === "view" && (i.mode !== current?.mode || (i.query ?? "") !== (current?.query ?? ""));
  let comment = "";

  function addTodo() {
    dirty = true;
    setTodos((items) => [...items, { title: "", done: false }]);
    requestAnimationFrame(() => {
      const field = todoEditor.querySelector(`.${styles.todoRow}:last-of-type input[type=text]`);
      if (field instanceof HTMLInputElement) field.focus();
    });
  }
  const attachments = createAttachments();
  onCleanup(attachments.dispose);
  let formEl!: HTMLFormElement;
  const local = useDrafts(i, props.workspace.config().mode, attachments);
  props.bindChanges(() => dirty || comment.length > 0, local.clear);
  const [busy, setBusy] = createSignal(false);
  async function save(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
    e.preventDefault();
    const { tags, parent_id, ...data } = Object.fromEntries(new FormData(e.currentTarget));
    if (busy()) return;
    const form = e.currentTarget;
    setBusy(true);
    try {
      if (typeof data.body === "string") data.body = await attachments.persist(data.body);
      if (!form.isConnected || !form.closest("dialog")?.open) return;
      const saved = await mutate("save", {
        ...i,
        ...(i.kind === "issue" && { todos: todos().filter((t) => t.title.trim()) }),
        ...data,
        title: String(data.title),
        ...(typeof tags === "string" && {
          tags: tags.split(/[\s,、，]+/u).filter(Boolean),
        }),
        ...(parent_id && { parent_id: Number(parent_id) }),
      });
      if (saved) local.clear();
    } catch (err) {
      if (form.isConnected) await props.workspace.handleWriteError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form
        ref={(el) => {
          formEl = el;
        }}
        inert={busy()}
        onSubmit={save}
        onInput={(event) => {
          if (event.target.id === "body" || event.target.id === "item-title")
            local.save(event.currentTarget);
          if (
            event.target.id !== "parent-search" &&
            event.target.closest("dialog") === event.currentTarget.closest("dialog")
          )
            dirty = true;
        }}
      >
        <div class={styles.heading}>
          <h2>
            {kinds[i.kind]}
            {i.id ? " #" + i.id : "を追加"}
          </h2>
          {i.kind === "issue" && i.id && (
            <button type="button" onClick={copyLink}>
              {copied() ? "コピーしました" : "リンクをコピー"}
            </button>
          )}
          {current && (
            <Voice
              label="この項目を音声で操作"
              onConflict={props.workspace.handleWriteError}
              command={async (call) => {
                const plan = await command(props.workspace, call, current);
                if (plan.kind === "change" && (dirty || comment))
                  throw new Error("編集中の内容を保存してから、もう一度お試しください。");
                return plan;
              }}
              changed={() => {
                closeEditor();
                props.workspace.refresh();
                props.workspace.refreshReviews();
              }}
            />
          )}
          {i.kind === "issue" && i.id && (
            <button type="button" onClick={() => props.workspace.openReviews(i.id)}>
              確認事項 <small>未確認 {props.workspace.pending(i.id)}</small>
            </button>
          )}
        </div>
        <For each={local.previous()}>
          {(row) => (
            <div class={styles.draft}>
              <span>
                下書き · {new Date(row.updated).toLocaleString("ja-JP")}　{row.title.slice(0, 40)}
              </span>
              <button type="button" onClick={() => local.recover(row, formEl)}>
                下書きを復元
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("この下書きを削除しますか？")) local.remove(row);
                }}
              >
                破棄
              </button>
            </div>
          )}
        </For>
        <div class={styles.field}>
          <label for="item-title">タイトル</label>
          <div class={voice.speechField}>
            <input id="item-title" type="text" name="title" required value={i.title || ""} />
            <Voice label="タイトル" />
          </div>
        </div>
        {["project", "issue"].includes(i.kind) && (
          <ItemPicker
            field="parent"
            name="parent_id"
            label="親"
            exclude={i.id}
            scope={i.kind === "project" ? "project_parent" : "issue_parent"}
            placeholder={
              i.kind === "project"
                ? "イニシアチブ名・ID で検索"
                : "プロジェクト名・イシュー名・ID で検索"
            }
            initial={i.parent_id ? all().find((row) => row.id === i.parent_id) : undefined}
            changed={() => {
              dirty = true;
            }}
          />
        )}
        {i.kind !== "view" && (
          <Period
            start={i.planned_start}
            end={i.planned_end}
            changed={() => {
              dirty = true;
            }}
          />
        )}
        {i.kind === "issue" && (
          <>
            <label>
              ステータス
              <select name="status" value={i.status || "backlog"}>
                {options(statuses)}
              </select>
            </label>
            <label>
              タグ（空白・カンマ区切り）
              <Input
                name="tags"
                aria-label="タグ"
                defaultValue={i.tags?.join(" ") || ""}
                placeholder="UI, デザイン"
              />
            </label>
            <label>
              期限
              <input type="date" name="due" value={i.due || ""} />
            </label>
            <div>
              <Body initial={i.body || ""} attachments={attachments} />
              {local.status() && <small>{local.status()}</small>}
            </div>
            <fieldset
              ref={(el) => {
                todoEditor = el;
              }}
              class={styles.todoEditor}
            >
              <legend>Todo</legend>
              <For each={todos()}>
                {(todo, n) => (
                  <div class={styles.todoRow}>
                    <input
                      type="checkbox"
                      aria-label={"Todo " + (n() + 1) + " を完了"}
                      checked={todo.done}
                      onChange={(e) => (todo.done = e.currentTarget.checked)}
                    />
                    <input
                      type="text"
                      aria-label={"Todo " + (n() + 1)}
                      value={todo.title}
                      placeholder="やることを入力"
                      onInput={(e) => (todo.title = e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.isComposing) {
                          e.preventDefault();
                          addTodo();
                        }
                      }}
                    />
                    <Voice label={"Todo " + (n() + 1)} />
                    <button
                      type="button"
                      aria-label={"Todo " + (n() + 1) + " を削除"}
                      onClick={() => {
                        dirty = true;
                        setTodos((items) => items.filter((t) => t !== todo));
                      }}
                    >
                      ×
                    </button>
                  </div>
                )}
              </For>
              <button type="button" onClick={addTodo}>
                ＋ Todoを追加
              </button>
            </fieldset>
            {i.id && (
              <dl class={styles.timestamps}>
                <dt>作成日時</dt>
                <dd>{timestamp(i.created_at)}</dd>
                <dt>完了日時</dt>
                <dd>{i.status === "done" ? timestamp(i.completed_at) : "未完了"}</dd>
              </dl>
            )}
          </>
        )}
        {i.kind === "view" && (
          <>
            <label>
              表示モード
              <select name="mode" value={i.mode}>
                {options(modes)}
              </select>
            </label>
            <QueryField initial={i.query || ""} field="view-scope" />
          </>
        )}
        <footer class={styles.actions}>
          <p role="alert">{error()}</p>
          <div class={bar}>
            {i.id && (
              <button
                type="button"
                onClick={() => mutate("archive", { id: i.id!, archived: !i.archived_at })}
              >
                {i.archived_at ? "復元" : "アーカイブ"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                local.clear();
                closeEditor();
              }}
            >
              キャンセル
            </button>
            <button class={ui.primary}>保存</button>
          </div>
        </footer>
      </form>
      {i.id && i.kind !== "view" && (
        <Comments
          target={props.workspace.commentTarget()}
          itemId={i.id}
          onDraft={(value) => {
            comment = value;
          }}
        />
      )}
    </>
  );
}
