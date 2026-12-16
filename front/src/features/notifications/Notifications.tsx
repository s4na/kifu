import { createSignal, For, onCleanup } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Notification as Notice } from "../../generated/bindings";
import type { Workspace } from "../../app/workspace";
import { dismissBackdrop } from "../../design/dialog";
import { Action, Icon } from "../../design/ui";
import { Profile } from "../people/Profile";
import styles from "./Notifications.module.css";

const labels: Record<string, string> = {
  mention: "メンション",
  reply: "コメントへの返信",
  review: "確認の依頼",
  answer: "確認への回答",
  assignment: "担当に追加",
};

function list(before?: number) {
  return api.POST("/api/notifications", { body: { before } }).then(unwrap);
}

export function Notifications(props: {
  workspace: Pick<Workspace, "config" | "openReviews" | "setNav" | "editById">;
}) {
  if (!props.workspace.config().me) return null;
  let dialog: HTMLDialogElement;
  let target: AbortController | undefined;
  const [rows, setRows] = createSignal<Notice[]>([]);
  const [unread, setUnread] = createSignal(0);
  const [next, setNext] = createSignal<number>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  async function load(before?: number) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      const data = await list(before);
      setRows((old) => (before ? [...old, ...data.notifications] : data.notifications));
      setNext(data.next);
      setUnread(data.unread);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  // Keep the current page and scroll position while the reader is in the inbox.
  function refresh() {
    if (!document.hidden && !dialog.open) void load();
  }
  queueMicrotask(() => void load());
  const timer = window.setInterval(refresh, 60000);
  window.addEventListener("focus", refresh);
  onCleanup(() => {
    clearInterval(timer);
    window.removeEventListener("focus", refresh);
  });

  async function read(row: Notice, open: boolean) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      if (!row.read_at) {
        const result = await api
          .POST("/api/notifications/read", { body: { id: row.id } })
          .then(unwrap);
        setUnread(result.unread);
        setRows((old) =>
          old.map((r) => (r.id === row.id ? { ...r, read_at: new Date().toISOString() } : r)),
        );
      }
      if (!open || !dialog.open) return;
      if (row.kind === "review" || row.kind === "answer") {
        props.workspace.openReviews(row.item_id, row.kind === "answer", row.related_id);
      } else {
        target = new AbortController();
        await props.workspace.editById(
          row.item_id,
          row.kind === "assignment" ? undefined : row.related_id,
          target.signal,
        );
      }
      dialog.close();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          props.workspace.setNav(false);
          dialog.showModal();
          void load();
        }}
      >
        <Icon name="bell" />
        通知
        {unread() > 0 && (
          <span class={styles.count} aria-label={"未読 " + unread() + " 件"}>
            {unread()}
          </span>
        )}
      </button>
      <dialog
        aria-label="通知"
        ref={(el) => {
          dialog = el;
        }}
        class={styles.dialog}
        onClick={dismissBackdrop}
        onClose={() => target?.abort()}
      >
        <header>
          <h2>
            通知 <small>未読 {unread()} 件</small>
          </h2>
          <Action disabled={busy()} onClick={() => load()}>
            更新
          </Action>
          <Action label="閉じる" icon="close" onClick={() => dialog.close()} />
        </header>
        <p role="alert">{error()}</p>
        <section aria-label="自分への通知">
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <article data-read={row().read_at ? "true" : "false"}>
                <div>
                  <small>{labels[row().kind] ?? row().kind}</small>
                  {row().actor_id && <Profile id={row().actor_id} />}
                  <time datetime={row().created_at}>
                    {new Date(row().created_at).toLocaleString("ja-JP")}
                  </time>
                </div>
                <div>
                  <button class={styles.title} disabled={busy()} onClick={() => read(row(), true)}>
                    {row().title}（ID {row().item_id}）
                  </button>
                  {!row().read_at && (
                    <Action disabled={busy()} onClick={() => read(row(), false)}>
                      既読にする
                    </Action>
                  )}
                </div>
              </article>
            )}
          </For>
          {busy() ? (
            <p role="status">読み込み中…</p>
          ) : (
            !rows().length && !error() && <p>まだ通知はありません。</p>
          )}
          {next() && (
            <button disabled={busy()} onClick={() => load(next())}>
              さらに読み込む
            </button>
          )}
        </section>
      </dialog>
    </>
  );
}
