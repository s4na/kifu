import { iconText } from "../../design/icons";
import { createEffect, createSignal, For, lazy, onCleanup } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Notification as Notice } from "../../generated/bindings";
import type { Workspace } from "../../app/workspace";
import { AsyncContent } from "../../app/AsyncContent";
import { Dialog, Action, Icon } from "../../design/ui";
import { Profile } from "../people/Profile";
import styles from "./Notifications.module.css";

const ActivityFeed = lazy(() => import("../activity/Activity"), { export: "ActivityFeed" });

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
  const personal = !!props.workspace.config().me;
  const [mine, setMine] = createSignal(personal);
  const [opened, setOpened] = createSignal(false);
  let dialog: HTMLDialogElement;
  let target: AbortController | undefined;
  const [rows, setRows] = createSignal<Notice[]>([]);
  const [unread, setUnread] = createSignal(0);
  const [next, setNext] = createSignal<number>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  async function load(before?: number) {
    if (!personal || busy()) return;
    setBusy(true);
    setError("");
    try {
      await pending;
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

  let pending: Promise<void> | undefined;
  createEffect(
    () => opened() && mine() && !busy() && rows(),
    (items) => {
      if (!items || !dialog.open || !("IntersectionObserver" in window)) return;
      const visible = new Set<number>();
      let dwell: number;
      function schedule() {
        clearTimeout(dwell);
        if (!visible.size || document.hidden) return;
        dwell = window.setTimeout(() => {
          if (!dialog.open || document.hidden || !mine() || busy()) return;
          pending = mark([...visible]).catch((e) => {
            setError(message(e));
          });
        }, 1000);
      }
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const id = Number(entry.target.getAttribute("data-id"));
            if (entry.intersectionRatio >= 0.5) visible.add(id);
            else visible.delete(id);
          }
          schedule();
        },
        { threshold: 0.5 },
      );
      dialog.querySelectorAll('[data-read="false"]').forEach((row) => observer.observe(row));
      document.addEventListener("visibilitychange", schedule);
      return () => {
        clearTimeout(dwell);
        observer.disconnect();
        observer.takeRecords();
        document.removeEventListener("visibilitychange", schedule);
      };
    },
  );

  async function mark(ids: number[]) {
    await pending;
    const result = await api.POST("/api/notifications/read", { body: { ids } }).then(unwrap);
    setUnread(result.unread);
    const now = new Date().toISOString();
    setRows((old) => old.map((r) => (ids.includes(r.id) ? { ...r, read_at: now } : r)));
  }

  async function read(row: Notice, open: boolean) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      if (!row.read_at) await mark([row.id]);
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
      <Action
        type="button"
        class={styles.bell}
        aria-label={unread() ? "通知、未読" + unread() + "件" : "通知"}
        title="通知"
        aria-haspopup="dialog"
        onClick={() => {
          props.workspace.setNav(false);
          setMine(personal);
          setOpened(true);
          dialog.showModal();
          void load();
        }}
      >
        <Icon name="bell" size={21} />
        {unread() > 0 && <span>{unread() > 99 ? "99+" : unread()}</span>}
      </Action>
      <Dialog
        closeInHeader
        aria-label="通知"
        bind={(el) => {
          dialog = el;
        }}
        class={styles.dialog}
        onClose={() => {
          setOpened(false);
          target?.abort();
        }}
      >
        <header>
          <h2>通知</h2>
          {personal && (
            <div class={styles.switcher}>
              <Action aria-pressed={mine() ? "true" : "false"} onClick={() => setMine(true)}>
                自分宛て{unread() > 0 && " " + unread()}
              </Action>
              <Action aria-pressed={mine() ? "false" : "true"} onClick={() => setMine(false)}>
                全体
              </Action>
            </div>
          )}
          {mine() && (
            <Action disabled={busy()} onClick={() => load()}>
              更新
            </Action>
          )}
          <Action label="閉じる" icon="close" onClick={() => dialog.close()} />
        </header>
        {opened() && !mine() && (
          <AsyncContent>
            <ActivityFeed />
          </AsyncContent>
        )}
        {opened() && mine() && (
          <>
            <p role="alert">{error()}</p>
            <section class={styles.inbox} aria-label="自分への通知">
              <For each={rows()} keyed={(row) => row.id}>
                {(row) => (
                  <article data-id={row().id} data-read={row().read_at ? "true" : "false"}>
                    <div>
                      <small>{labels[row().kind] ?? row().kind}</small>
                      {row().actor_id && <Profile id={row().actor_id} />}
                      <time datetime={row().created_at}>
                        {new Date(row().created_at).toLocaleString("ja-JP")}
                      </time>
                    </div>
                    <div>
                      <Action
                        class={styles.title}
                        title={"ID " + row().item_id}
                        disabled={busy()}
                        onClick={() => read(row(), true)}
                      >
                        {iconText(row().title || "ID " + row().item_id)}
                      </Action>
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
                <Action disabled={busy()} onClick={() => load(next())}>
                  さらに読み込む
                </Action>
              )}
            </section>
          </>
        )}
      </Dialog>
    </>
  );
}
