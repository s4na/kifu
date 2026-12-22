import { iconPalette, IconPicker } from "../../design/iconPalette";
import { type Extraction, loadItem, save as createItem, message } from "../../api/client";
import { browserURL } from "../../app/route";
import { Recurrence } from "../calendar/Recurrence";
import { parseRule, units } from "../calendar/rule";
import { guardChanges, confirmLeave } from "../../app/navigation";
import { IssueContext, ItemDetails } from "./ItemDetails";
import { RelatedLinks } from "./RelatedLinks";
import { Assignments } from "./Assignments";
import { StatusPicker } from "../issues/StatusPicker";
import { maximize, takeTransfer, type Transfer } from "./transfer";
import { itemURL, leave, withReturn } from "../../app/pages";
import { highlight } from "../../design/motion";
import { Dialog, Action, Check, Icon, StatusDot } from "../../design/ui";
import { nextViewTitle } from "../views/names";
import { ViewScope, saveScopedView, deleteScopedView } from "../views/scoped";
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
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { options, kinds, modes, priorities } from "../../app/items";
import { createRowDrag } from "../../app/order";
import type { Todo, Comment, Mode } from "../../generated/bindings";
import styles from "./Editor.module.css";
import type { Draft, Workspace } from "../../app/workspace";
const bar = `${ui.bar} ${styles.bar}`;
function revealInvalid(el: HTMLDetailsElement) {
  el.addEventListener(
    "invalid",
    () => {
      el.open = true;
    },
    true,
  );
}
function timestamp(value?: string) {
  return value ? <time datetime={value}>{new Date(value).toLocaleString("ja-JP")}</time> : "不明";
}

export function Detail(props: { workspace: Workspace; item: Draft }) {
  if (props.workspace.config().read_only || !location.hash.startsWith("#expand=")) {
    return <DetailEditor {...props} />;
  }
  // Consume the one-use draft only after the editor module has loaded.
  const item = props.item;
  const handoff = createMemo(async () => ({ transfer: await takeTransfer(item) }));
  return (
    <Show when={handoff()} keyed>
      {({ transfer }) => <DetailEditor {...props} transfer={transfer} />}
    </Show>
  );
}

function DetailEditor(props: { workspace: Workspace; item: Draft; transfer?: Transfer }) {
  let hasChanges = () => false;
  guardChanges(() => hasChanges());
  return (
    <main class={styles.detail}>
      <div
        class={styles.editor}
        data-detail-editor=""
        data-edited={props.transfer ? "" : undefined}
        onInput={(e) => e.currentTarget.setAttribute("data-edited", "")}
        onClick={(e) => {
          if (hasChanges()) e.currentTarget.setAttribute("data-edited", "");
        }}
      >
        <Editor
          item={props.transfer?.item ?? props.item}
          workspace={props.workspace}
          transfer={props.transfer}
          detail
          bindChanges={(check) => {
            hasChanges = check;
          }}
        />
      </div>
    </main>
  );
}
type EditorProps = {
  item: Draft;
  workspace: Workspace;
  transfer?: Transfer;
  detail?: boolean;
  dismiss?: () => void;
  bindChanges: (check: () => boolean, clear: () => void, saving: () => boolean) => void;
};
export function Editor(props: EditorProps) {
  const [item, setItem] = createSignal(props.item);
  const [hideDone, setHideDone] = createSignal(false);
  let protectedInput = () => false;
  const id = props.item.id;
  if (id && props.item.kind !== "view" && !props.transfer) {
    const blocked = () =>
      protectedInput() ||
      !!document.querySelector(
        "[data-sharing], dialog dialog[open], [data-detail-editor] dialog[open], [data-dragging]",
      );
    props.workspace.onDataChange(async () => {
      if (blocked()) return;
      const fresh = await loadItem(id);
      if (blocked()) return;
      if (JSON.stringify(fresh) !== JSON.stringify(item())) setItem(fresh);
      return true;
    });
  }
  return (
    <For each={[item()]}>
      {(row) => (
        <EditorFields
          {...props}
          item={row}
          hideDone={hideDone}
          setHideDone={setHideDone}
          protect={(check) => {
            protectedInput = check;
          }}
        />
      )}
    </For>
  );
}

function EditorFields(
  props: EditorProps & {
    hideDone: () => boolean;
    setHideDone: (value: boolean) => void;
    protect: (check: () => boolean) => void;
  },
) {
  const { closeEditor, error, mutate, all } = props.workspace;
  let relatedURLs = () => i.related_urls ?? [];
  let todoEditor: HTMLFieldSetElement;
  const i = props.item;
  const creatingIssue = i.kind === "issue" && !i.id && !props.detail;
  const readOnly = props.workspace.config().read_only;
  const canCapture = !readOnly && i.kind === "issue" && !creatingIssue;
  let autoTitle = i.kind === "view" && !i.id && !i.scopedView && !i.title && !props.transfer;
  const [title, setTitle] = createSignal(
    autoTitle ? nextViewTitle(i.mode || "list", props.workspace.viewTitles()) : (i.title ?? ""),
  );
  // Only a shared view can be transferred to the full-page editor.
  const [scope, setScope] = createSignal(
    i.scopedView?.team_id
      ? "team:" + i.scopedView.team_id
      : i.kind === "view" && !i.id && !props.transfer && props.workspace.config().me
        ? "personal"
        : "shared",
  );
  const [copied, setCopied] = createSignal(false);
  let copyTimer: number | undefined;
  onCleanup(() => window.clearTimeout(copyTimer));
  async function copyLink(button: HTMLButtonElement) {
    const link = new URL(browserURL(itemURL(i)), location.origin).href;
    try {
      await navigator.clipboard.writeText(link);
      if (!button.isConnected) return;
      setCopied(true);
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
      window.prompt("イシューへのリンク", link);
      return;
    }
    highlight(button, true);
  }
  const [assignments, setAssignments] = createSignal(i.assignments ?? []);
  const [due, setDue] = createSignal(i.due ?? "");
  const [recurrence, setRecurrence] = createSignal(i.recurrence ?? "");
  const [status, setStatus] = createSignal(i.status ?? "backlog");
  const [todos, setTodos] = createSignal<Todo[]>((i.todos ?? []).map((todo) => ({ ...todo })));
  const current = i.id
    ? i.kind === "issue"
      ? i
      : (all().find((row) => row.id === i.id) ?? i)
    : undefined;
  const savedView = i.scopedView ?? current;
  let dirty =
    i.kind === "view" &&
    (i.mode !== savedView?.mode || (i.query ?? "") !== (savedView?.query ?? ""));
  let comment = props.transfer?.comment ?? "";
  let reply: Comment | undefined = props.transfer?.reply;
  if (props.transfer) dirty = true;

  const todoDrag = createRowDrag(
    (source: Todo, target: Todo) => {
      const from = todos().indexOf(source);
      const to = todos().indexOf(target);
      if (from < 0 || to < 0 || from === to) return;
      return { from, to, after: from < to };
    },
    ({ from, to }) => {
      dirty = true;
      setTodos((items) => items.toSpliced(from, 1).toSpliced(to, 0, items[from]));
    },
  );
  function addTodo() {
    dirty = true;
    setTodos((items) => [...items, { title: "", done: false }]);
    requestAnimationFrame(() => {
      const field = todoEditor.querySelector(`.${styles.todoRow}:last-of-type input[type=text]`);
      if (field instanceof HTMLInputElement) {
        field.focus();
        highlight(field);
      }
    });
  }
  const attachments = createAttachments();
  if (props.transfer) attachments.restore(props.transfer.images);
  onCleanup(attachments.dispose);
  let formEl!: HTMLFormElement;
  const [busy, setBusy] = createSignal(false);
  function values(): Draft {
    const { tags, parent_id, ...data } = Object.fromEntries(new FormData(formEl));
    return {
      ...i,
      ...data,
      title: String(data.title),
      ...(i.kind === "issue" && {
        status: status(),
        recurrence: recurrence(),
        related_urls: relatedURLs(),
        assignments: assignments().map((r) => ({ ...r })),
        todos: todos().map((t) => ({ ...t })),
      }),
      ...(typeof tags === "string" && { tags: tags.split(/[\s,、，]+/u).filter(Boolean) }),
      ...(parent_id && { parent_id: Number(parent_id) }),
    } as Draft;
  }
  const [expandError, setExpandError] = createSignal("");
  async function expand() {
    if (busy()) return;
    const item = values();
    setBusy(true);
    try {
      if (dirty || comment || !i.id)
        await maximize({
          item,
          images: attachments.files(item.body ?? ""),
          comment,
          reply,
          draftId: local.id,
        });
      else location.assign(browserURL(withReturn(itemURL(i))));
    } catch {
      setBusy(false);
      setExpandError("詳細ページに移動できません。編集中の内容はこの画面に残っています。");
    }
  }
  let stopSharing = () => {};
  async function save(extraction?: Extraction) {
    if (busy()) return;
    if (
      comment &&
      !(await confirmLeave(
        "保存して閉じる",
        "項目を保存して閉じると、未投稿のコメントは失われます。",
      ))
    )
      return;
    stopSharing();
    const form = formEl;
    setBusy(true);
    try {
      const data = values();
      if (typeof data.body === "string") data.body = await attachments.persist(data.body);
      if (!form.isConnected || (!props.detail && !form.closest("dialog")?.open)) return;
      if (scope() !== "shared") {
        const saved = await saveScopedView(i.scopedView, scope(), data);
        dirty = false;
        location.replace(browserURL("/views/s" + saved.id));
        return;
      }
      const saved = await mutate(
        "save",
        {
          ...data,
          title: data.title!,
          todos: data.todos?.filter((t) => t.title.trim()),
        },
        extraction,
      );
      if (saved) {
        dirty = false;
        comment = "";
        local.clear();
        if (props.detail) {
          if (i.kind === "view" && typeof saved === "object")
            location.replace(browserURL("/views/" + saved.id));
          else leave();
        }
      }
    } catch (err) {
      if (form.isConnected) await props.workspace.handleWriteError(err);
    } finally {
      setBusy(false);
    }
  }
  const { hideDone, setHideDone } = props;
  const completed = () => todos().filter((todo) => todo.done).length;

  let archiveDialog: HTMLDialogElement;
  async function archive(reason: string) {
    if (await mutate("archive", { id: i.id!, archived: !i.archived_at, reason })) {
      dirty = false;
      comment = "";
      if (props.detail) leave();
    }
  }
  let extract: HTMLDialogElement;
  const [choices, setChoices] = createSignal<Todo[]>([]);
  const [selected, setSelected] = createSignal<number[]>([]);
  const [childTitle, setChildTitle] = createSignal("");
  function openExtraction() {
    if (!formEl.reportValidity()) return;
    const rows = todos().filter((todo) => todo.title.trim());
    setChoices(rows);
    setSelected(rows.length === 1 ? [0] : []);
    setChildTitle(rows.length === 1 ? rows[0].title : "");
    extract.showModal();
  }
  let capture: HTMLDialogElement;
  const [adding, setAdding] = createSignal(false);
  const [captureError, setCaptureError] = createSignal("");
  const [notice, setNotice] = createSignal("");
  async function captureIssue(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("idea") ?? "").trim();
    if (adding()) return;
    if (!title) return setCaptureError("タイトルを入力してください。");
    setAdding(true);
    setCaptureError("");
    try {
      await createItem({ kind: "issue", title, status: "todo" });
      form.reset();
      capture.close();
      setNotice("「やる」に追加しました。");
      void props.workspace.refresh();
    } catch (error) {
      setCaptureError(message(error));
    } finally {
      setAdding(false);
    }
  }
  const [parentId, setParentId] = createSignal(i.parent_id);
  const [parent, setParent] = createSignal(
    all().find((row) => row.id === i.parent_id)?.title ?? (i.parent_id ? "親 #" + i.parent_id : ""),
  );
  const hierarchy = () => (
    <>
      {["project", "issue"].includes(i.kind) && (
        <ItemPicker
          field="parent"
          name="parent_id"
          label="親"
          exclude={i.id}
          scope={i.kind === "project" ? "project_parent" : "issue_parent"}
          placeholder={
            i.kind === "project" ? "目標名・ID で検索" : "プロジェクト名・イシュー名・ID で検索"
          }
          initialId={i.parent_id}
          initial={i.parent_id ? all().find((row) => row.id === i.parent_id) : undefined}
          changed={(row) => {
            setParentId(row?.id);
            setParent(row?.title ?? "");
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
    </>
  );
  const heading = () => (
    <header class={props.detail ? styles.pageHeader : styles.heading}>
      {props.detail && (
        <Action class={styles.back} type="button" aria-label="戻る" onClick={leave}>
          <Icon name="back" size={20} />
        </Action>
      )}
      <h2>
        {kinds[i.kind]}
        {i.scopedView ? "を編集" : i.id ? " " + i.id : "を追加"}
      </h2>
      {canCapture && (
        <Action
          type="button"
          title="別のイシューを追加"
          aria-label="別のイシューを追加"
          onClick={() => {
            setCaptureError("");
            setNotice("");
            capture.showModal();
            capture.querySelector("input")?.focus();
          }}
        >
          <Icon name="plus" />
        </Action>
      )}
      {i.kind === "issue" && i.id && (
        <Action
          type="button"
          onClick={(e) => copyLink(e.currentTarget)}
          aria-label={copied() ? "コピーしました" : "リンクをコピー"}
          title="リンクをコピー"
        >
          <Icon name={copied() ? "check" : "link"} />
          {props.detail && <span>{copied() ? "コピーしました" : "リンクをコピー"}</span>}
        </Action>
      )}
      {!readOnly && scope() === "shared" && (current || !i.id) && (
        <Voice
          label="音声で操作"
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
        <Action
          type="button"
          onClick={() => props.workspace.openReviews(i.id)}
          aria-label={props.workspace.pending(i.id) ? "確認事項（未確認あり）" : "確認事項"}
          title="確認事項"
        >
          <Icon name="review" />
          {props.detail && <span>確認事項</span>}
          {props.workspace.pending(i.id) > 0 && <StatusDot label="未確認あり" />}
        </Action>
      )}
      {!props.detail && scope() === "shared" && (
        <Action
          type="button"
          aria-label="最大化"
          title="詳細ページで開く"
          onClick={readOnly ? () => location.assign(browserURL(withReturn(itemURL(i)))) : expand}
        >
          <Icon name="maximize" />
        </Action>
      )}
      {!readOnly && props.detail && (
        <Action variant="primary" type="submit" form="detail-form" disabled={busy()}>
          保存
        </Action>
      )}
    </header>
  );
  const timestamps = () =>
    i.id &&
    i.kind === "issue" && (
      <dl class={styles.timestamps}>
        <dt>作成日時</dt>
        <dd>{timestamp(i.created_at)}</dd>
        <dt>完了日時</dt>
        <dd>{i.status === "done" ? timestamp(i.completed_at) : "未完了"}</dd>
      </dl>
    );
  const comments = () =>
    i.id &&
    i.kind !== "view" && (
      <Comments
        onDataChange={props.workspace.onDataChange}
        config={props.workspace.config()}
        titles={props.workspace.issueTitles()}
        initial={props.transfer?.comment}
        initialReply={props.transfer?.reply}
        onReply={(value) => {
          reply = value;
        }}
        target={props.workspace.commentTarget()}
        itemId={i.id}
        onDraft={(value) => {
          comment = value;
        }}
      />
    );
  if (readOnly) {
    if (!i.id)
      return (
        <div>
          <p>閲覧のみのため、項目を追加できません。</p>
          <Action onClick={closeEditor}>戻る</Action>
        </div>
      );
    return (
      <>
        {props.detail && heading()}
        <article class={styles.viewer}>
          {!props.detail && heading()}
          <ItemDetails item={i} workspace={props.workspace} attachments={attachments} />
          {i.kind === "issue" && (
            <details class={styles.settings}>
              <summary>日時</summary>
              {timestamps()}
            </details>
          )}
        </article>
        {comments()}
      </>
    );
  }
  const local = useDrafts(i, props.workspace.config().mode, attachments, props.transfer?.draftId);
  props.protect(
    () =>
      dirty || !!comment || !!reply || busy() || !!formEl?.querySelector("#parent-search:focus"),
  );
  props.bindChanges(() => dirty || comment.length > 0, local.clear, busy);
  return (
    <>
      {props.detail && heading()}
      <form
        id={props.detail ? "detail-form" : undefined}
        ref={(el) => {
          formEl = el;
        }}
        inert={busy()}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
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
        {!props.detail && heading()}
        {notice() && <small role="status">{notice()}</small>}
        {expandError() && <p role="alert">{expandError()}</p>}
        <For each={local.previous()}>
          {(row) => (
            <div class={styles.draft}>
              <span>
                下書き · {new Date(row.updated).toLocaleString("ja-JP")}　{row.title.slice(0, 40)}
              </span>
              <Action type="button" onClick={() => local.recover(row, formEl)}>
                下書きを復元
              </Action>
              <Action
                type="button"
                onClick={() => {
                  if (window.confirm("この下書きを削除しますか？")) local.remove(row);
                }}
              >
                破棄
              </Action>
            </div>
          )}
        </For>
        <div class={props.detail ? styles.pageTitle : styles.field}>
          {!props.detail && <label for="item-title">タイトル</label>}
          <div class={voice.speechField}>
            <input
              aria-label="タイトル"
              placeholder="タイトル（: でアイコンを検索）"
              ref={(el) => {
                iconPalette(el);
                if (creatingIssue)
                  requestAnimationFrame(() => {
                    const dialog = el.closest("dialog");
                    if (dialog?.matches(":modal") && !dialog.querySelector("dialog:modal"))
                      el.focus({ preventScroll: true });
                  });
              }}
              id="item-title"
              type="text"
              name="title"
              required
              value={title()}
              onInput={() => {
                autoTitle = false;
              }}
            />
            <IconPicker label="タイトル" />
            <Voice label="タイトル" />
          </div>
        </div>
        {i.kind !== "issue" && hierarchy()}
        {i.kind === "issue" && (
          <>
            <IssueContext parentId={parentId()} items={all()} />
            <div class={styles.field} data-status-field="">
              <label>ステータス</label>
              <StatusPicker
                label="ステータス"
                value={status()}
                change={(v) => {
                  dirty = true;
                  setStatus(v);
                }}
              />
            </div>
            <label>
              期限{recurrence() && "（必須）"}
              <input
                type="date"
                name="due"
                value={due()}
                onInput={(e) => setDue(e.currentTarget.value)}
                required={!!recurrence()}
              />
            </label>
            <div>
              <Body
                revision={
                  props.workspace.config().collaboration &&
                  i.id &&
                  i.version &&
                  !i.archived_at &&
                  !props.transfer
                    ? { issue: i.id, version: i.version }
                    : undefined
                }
                bindStop={(stop) => {
                  stopSharing = stop;
                }}
                titles={props.workspace.issueTitles()}
                initial={i.body || ""}
                attachments={attachments}
              />
              {local.status() && <small>{local.status()}</small>}
            </div>
            <details
              class={styles.settings}
              open={!creatingIssue || !!i.todos?.length || !!i.assignments?.length}
              ref={revealInvalid}
            >
              <summary>TODO・担当者・実績工数</summary>
              <div class={styles.fields}>
                <fieldset
                  ref={(el) => {
                    todoEditor = el;
                  }}
                  class={styles.todoEditor}
                >
                  <legend>
                    TODO{" "}
                    {!!todos().length && (
                      <small>
                        {completed()}/{todos().length}
                      </small>
                    )}
                    {(completed() > 0 || hideDone()) && (
                      <Action
                        type="button"
                        aria-pressed={hideDone() ? "true" : "false"}
                        onClick={() => setHideDone(!hideDone())}
                      >
                        {hideDone() ? "完了済みを表示" : "完了済みを隠す"}
                      </Action>
                    )}
                  </legend>
                  <For each={todos()}>
                    {(todo, n) => (
                      <div
                        class={styles.todoRow}
                        hidden={hideDone() && todo.done}
                        {...todoDrag(todo)}
                      >
                        {todos().length > 1 && (
                          <span class={styles.grip} draggable="true" title="ドラッグして並べ替え">
                            ⠿
                          </span>
                        )}
                        <Check
                          label={"TODO " + (n() + 1) + " を完了"}
                          checked={todo.done}
                          change={(done) => {
                            dirty = true;
                            setTodos((items) =>
                              items.map((t) => (t === todo ? { ...t, done } : t)),
                            );
                          }}
                        />
                        <input
                          type="text"
                          aria-label={"TODO " + (n() + 1)}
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
                        <Voice label={"TODO " + (n() + 1)} />
                        <Action
                          type="button"
                          aria-label={"TODO " + (n() + 1) + " を削除"}
                          onClick={() => {
                            dirty = true;
                            setTodos((items) => items.filter((t) => t !== todo));
                          }}
                        >
                          ×
                        </Action>
                      </div>
                    )}
                  </For>
                  <Action type="button" onClick={addTodo}>
                    ＋ TODOを追加
                  </Action>
                  {!i.archived_at && todos().length > 0 && (
                    <Action onClick={openExtraction}>子イシューに切り出す</Action>
                  )}
                </fieldset>
                <small>
                  実績工数は直接入力できます。作業ログがある人はログを優先して集計します。
                </small>
                <Assignments
                  rows={assignments()}
                  users={props.workspace.config().users ?? []}
                  change={(rows) => {
                    dirty = true;
                    setAssignments(rows);
                  }}
                />
              </div>
            </details>
            <details class={styles.settings} ref={revealInvalid}>
              <summary>
                詳細設定<span>{parent() || "親・作業期間・タグ・関連URLなど"}</span>
              </summary>
              <div class={styles.fields}>
                {hierarchy()}
                <label>
                  優先度
                  <select name="priority" value={i.priority ?? ""}>
                    {options(priorities)}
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
                  繰り返し
                  <select
                    value={parseRule(recurrence()).unit}
                    onChange={(e) => setRecurrence(e.currentTarget.value)}
                  >
                    {options(units)}
                  </select>
                </label>
                <div class={styles.dates}>
                  <label>
                    リリース日（任意）
                    <input type="date" name="release_date" value={i.release_date || ""} />
                  </label>
                  <label>
                    再開予定日
                    <input type="date" name="resume_date" value={i.resume_date || ""} />
                  </label>
                </div>
                {recurrence() && (
                  <Recurrence
                    id={i.id}
                    value={recurrence()}
                    due={due()}
                    change={(v) => {
                      dirty = true;
                      setRecurrence(v);
                    }}
                  />
                )}
                <RelatedLinks
                  initial={i.related_urls ?? []}
                  change={() => {
                    dirty = true;
                  }}
                  bind={(read) => {
                    relatedURLs = read;
                  }}
                />
                {timestamps()}
              </div>
            </details>
          </>
        )}
        {i.kind === "view" && (
          <>
            <label>
              表示モード
              <select
                name="mode"
                value={i.mode || "list"}
                onChange={(e) => {
                  if (autoTitle)
                    setTitle(
                      nextViewTitle(e.currentTarget.value as Mode, props.workspace.viewTitles()),
                    );
                }}
              >
                {options(modes)}
              </select>
            </label>
            {props.workspace.config().me && (
              <ViewScope
                config={props.workspace.config()}
                value={scope()}
                fixed={!!i.id || !!i.scopedView}
                change={setScope}
              />
            )}
            <QueryField
              initial={i.query || ""}
              field="view-scope"
              config={props.workspace.config()}
            />
          </>
        )}
        <footer class={styles.actions}>
          <p role="alert">{error()}</p>
          <div class={bar}>
            {i.scopedView && (
              <Action
                type="button"
                onClick={async () => {
                  if (!window.confirm("このビューを削除しますか？ イシューは残ります。")) return;
                  setBusy(true);
                  try {
                    await deleteScopedView(i.scopedView!);
                    dirty = false;
                    location.replace(browserURL("/issues"));
                  } catch (err) {
                    await props.workspace.handleWriteError(err);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                ビューを削除
              </Action>
            )}
            {i.id && (
              <Action
                type="button"
                onClick={async () => {
                  if (
                    (dirty || comment) &&
                    !(await confirmLeave(i.archived_at ? "復元する" : "アーカイブする"))
                  )
                    return;
                  if (i.archived_at) await archive("");
                  else archiveDialog.showModal();
                }}
              >
                {i.archived_at ? "復元" : "アーカイブ"}
              </Action>
            )}
            {!props.detail && (
              <>
                <Action type="button" onClick={props.dismiss}>
                  キャンセル
                </Action>
                <Action type="submit" variant="primary">
                  {creatingIssue ? "追加" : "保存"}
                </Action>
              </>
            )}
          </div>
        </footer>
      </form>
      {i.kind === "issue" && !i.archived_at && (
        <Dialog
          aria-label="子イシューに切り出す"
          bind={(el) => {
            extract = el;
          }}
        >
          <form
            class={styles.extract}
            onSubmit={(e) => {
              e.preventDefault();
              if (!childTitle().trim() || !selected().length) return;
              extract.close();
              void save({ title: childTitle().trim(), indexes: selected() });
            }}
          >
            <h2>子イシューに切り出す</h2>
            <label>
              子イシューのタイトル
              <input
                required
                ref={iconPalette}
                value={childTitle()}
                onInput={(e) => setChildTitle(e.currentTarget.value)}
              />
            </label>
            <p>選んだTODOを移し、編集中の内容も保存します。</p>
            {!choices().length && <p role="alert">先にTODOを入力してください。</p>}
            <div class={styles.choices}>
              <For each={choices()}>
                {(todo, n) => (
                  <label>
                    <Check
                      label={todo.title}
                      checked={selected().includes(n())}
                      change={(checked) =>
                        setSelected((rows) =>
                          checked ? [...rows, n()] : rows.filter((index) => index !== n()),
                        )
                      }
                    />
                    <span>{todo.title}</span>
                    {todo.done && <small>完了</small>}
                  </label>
                )}
              </For>
            </div>
            <div class={bar}>
              <Action onClick={() => extract.close()}>キャンセル</Action>
              <Action
                type="submit"
                variant="primary"
                disabled={!childTitle().trim() || !selected().length}
              >
                保存して切り出す
              </Action>
            </div>
          </form>
        </Dialog>
      )}
      {canCapture && (
        <Dialog
          bind={(el) => {
            capture = el;
          }}
          aria-label="別のイシューを追加"
          onDismiss={() => {
            if (!adding()) capture.close();
          }}
        >
          <form onSubmit={captureIssue}>
            <h2>別のイシューを追加</h2>
            <label>
              タイトル
              <input ref={iconPalette} name="idea" required disabled={adding()} />
            </label>
            <p role="alert">{captureError()}</p>
            <div class={bar}>
              <Action type="button" disabled={adding()} onClick={() => capture.close()}>
                キャンセル
              </Action>
              <Action variant="primary" type="submit" disabled={adding()}>
                「やる」に追加
              </Action>
            </div>
          </form>
        </Dialog>
      )}
      <Dialog
        bind={(el) => {
          archiveDialog = el;
        }}
        aria-label="アーカイブ"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
            archiveDialog.close();
            void archive(reason);
          }}
        >
          <h2>アーカイブ</h2>
          <label>
            理由（任意）
            <textarea name="reason" rows={3} />
          </label>
          <div class={bar}>
            <Action onClick={() => archiveDialog.close()}>キャンセル</Action>
            <Action type="submit" variant="primary">
              アーカイブする
            </Action>
          </div>
        </form>
      </Dialog>
      {comments()}
    </>
  );
}
