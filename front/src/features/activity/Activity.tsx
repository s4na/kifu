import { dismissBackdrop } from "../../design/dialog";
import type { JSX } from "@solidjs/web";
import { createSignal, For } from "solid-js";
import { api, unwrap, message } from "../../api/client";
import { statuses, kinds } from "../../app/items";
import type { ActivityList } from "../../generated/bindings";
import { Profile } from "../people/Profile";
import { Action } from "../../design/ui";
import styles from "./Activity.module.css";

type EventRow = NonNullable<ActivityList["activities"]>[number];
const actions: Record<string, string> = {
  undo: "変更を取り消し",
  create: "作成",
  edit: "編集",
  archive: "アーカイブ",
  restore: "復元",
  move: "かんばんで移動",
  check: "Todo を完了",
  uncheck: "Todo を未完了に変更",
  comment: "コメントを投稿",
  review: "確認を依頼",
  answer: "確認事項に回答",
  sprint: "スプリント設定を変更",
};
const fields: Record<string, string> = {
  title: "タイトル",
  body: "本文",
  due: "期限",
  priority: "優先度",
  recurrence: "繰り返し",
  status: "ステータス",
  parent_id: "親",
  planned_start: "開始日",
  planned_end: "終了日",
  tags: "タグ",
  resume_date: "再開予定日",
  release_date: "リリース日",
  related_urls: "関連URL",
  assignments: "担当者と工数",
  todos: "Todo",
  mode: "表示モード",
  query: "検索条件",
};
const sources: Record<string, string> = { web: "Web", cli: "CLI", mcp: "MCP" };
function describe(row: EventRow) {
  const labels = (row.fields ?? []).filter((k) => k !== "status").map((k) => fields[k] ?? k);
  if (row.from_status && row.to_status)
    labels.unshift(
      statuses[row.from_status as keyof typeof statuses] +
        " → " +
        statuses[row.to_status as keyof typeof statuses],
    );
  if (row.action === "check" || row.action === "uncheck") labels.push(row.related_id + " 件目");
  if (row.action === "comment") labels.push("ID " + row.related_id);
  return [actions[row.action] ?? row.action, ...labels].join(" · ");
}

export function Activity(props: {
  readOnly?: boolean;
  changed: () => void;
  close: () => void;
  floating: () => JSX.Element;
  bind: (open: () => void) => void;
  review: (item: number, id: number) => void;
}) {
  let dialog!: HTMLDialogElement;
  let serial = 0;
  const [rows, setRows] = createSignal<EventRow[]>([]);
  const [source, setSource] = createSignal("");
  const [item, setItem] = createSignal<number>();
  const [next, setNext] = createSignal<number>();
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  async function load(origin: string, id?: number, before?: number) {
    const request = ++serial;
    setError("");
    setLoading(true);
    setSource(origin);
    setItem(id);
    if (!before) {
      setRows([]);
      setNext(undefined);
    }
    try {
      const result = await api
        .POST("/api/activity", { body: { source: origin, item_id: id, before } })
        .then(unwrap);
      if (request !== serial) return;
      setRows((old) => [...old, ...(result.activities ?? [])]);
      setNext(result.next);
    } catch (e) {
      if (request === serial) setError(message(e));
    } finally {
      if (request === serial) setLoading(false);
    }
  }
  async function undo(row: EventRow) {
    const text =
      row.action === "create" ? "作成した項目をアーカイブしますか？" : "この変更を取り消しますか？";
    if (!window.confirm(row.title + "\n" + describe(row) + "\n" + text)) return;
    setLoading(true);
    try {
      await api.POST("/api/undo", { body: { id: row.id } }).then(unwrap);
      props.changed();
      await load(source(), item());
    } catch (e) {
      setError(message(e));
      setLoading(false);
    }
  }
  props.bind(() => {
    dialog.showModal();
    load("");
  });
  return (
    <dialog
      aria-label="アクティビティ"
      class={styles.dialog}
      onClose={props.close}
      onClick={dismissBackdrop}
      ref={(el) => {
        dialog = el;
      }}
    >
      <header>
        <h2>アクティビティ</h2>
        <Action label="閉じる" icon="close" onClick={() => dialog.close()} />
      </header>
      <div class={styles.controls}>
        <select
          aria-label="操作元"
          value={source()}
          onChange={(e) => load(e.currentTarget.value, item())}
        >
          <option value="">すべての操作元</option>
          {Object.entries(sources).map(([key, name]) => (
            <option value={key}>{name}</option>
          ))}
        </select>
        {item() && <button onClick={() => load(source())}>ID {item()} ×</button>}
        <button disabled={loading()} onClick={() => load(source(), item())}>
          更新
        </button>
      </div>
      <section aria-label="変更履歴">
        <For each={rows()}>
          {(row) => (
            <article>
              <div class={styles.meta}>
                <time datetime={row.created_at}>
                  {new Date(row.created_at).toLocaleString("ja-JP")}
                </time>
                <span>
                  {row.actor_id && <Profile id={row.actor_id} />} {sources[row.source]}{" "}
                  {row.can_undo && !props.readOnly && (
                    <button class={styles.link} disabled={loading()} onClick={() => undo(row)}>
                      取り消す
                    </button>
                  )}
                </span>
              </div>
              {row.item_id && (
                <button
                  class={styles.target}
                  title="この項目の履歴に絞る"
                  onClick={() => load(source(), row.item_id)}
                >
                  {kinds[row.kind as keyof typeof kinds]} {row.item_id}　{row.title}
                </button>
              )}
              <div>
                {describe(row)}{" "}
                {row.item_id && row.related_id && ["answer", "review"].includes(row.action) && (
                  <button
                    class={styles.link}
                    onClick={() => {
                      props.review(row.item_id!, row.related_id!);
                    }}
                  >
                    確認 {row.related_id} ↗
                  </button>
                )}
              </div>
            </article>
          )}
        </For>
        <p role="alert">{error()}</p>
        {loading() ? (
          <p role="status">読み込み中…</p>
        ) : (
          !error() && !rows().length && <p>該当する履歴はありません。</p>
        )}
        {next() && (
          <button disabled={loading()} onClick={() => load(source(), item(), next())}>
            さらに読み込む
          </button>
        )}
      </section>
      {props.floating()}
    </dialog>
  );
}
