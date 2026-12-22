import { iconText } from "../../design/icons";
import { Action } from "../../design/ui";
import { browserURL } from "../../app/route";
import { createSignal, For } from "solid-js";
import { api, unwrap, message } from "../../api/client";
import { statuses, itemLabel } from "../../app/items";
import type { ActivityList } from "../../generated/bindings";
import { Profile } from "../people/Profile";
import styles from "./Activity.module.css";

type EventRow = NonNullable<ActivityList["activities"]>[number];
const actions: Record<string, string> = {
  undo: "変更を取り消し",
  create: "作成",
  edit: "編集",
  archive: "アーカイブ",
  restore: "復元",
  move: "かんばんで移動",
  check: "TODO を完了",
  uncheck: "TODO を未完了に変更",
  comment: "コメントを投稿",
  review: "確認を依頼",
  answer: "確認事項に回答",
  sprint: "スプリント設定を変更",
};
const fields: Record<string, string> = {
  title: "タイトル",
  body: "本文",
  due: "期限",
  recurrence: "繰り返し",
  status: "ステータス",
  parent_id: "親",
  planned_start: "開始日",
  planned_end: "終了日",
  tags: "タグ",
  resume_date: "再開予定日",
  release_date: "リリース日",
  related_urls: "関連URL",
  assignments: "担当者と実績工数",
  todos: "TODO",
  todo_completed: "TODO を完了",
  mode: "表示モード",
  query: "検索条件",
};
const sources: Record<string, string> = { web: "Web", cli: "CLI", mcp: "MCP" };
function describe(row: EventRow) {
  const labels = (row.fields ?? [])
    .filter((k) => k !== "status" && k !== "priority")
    .map((k) => fields[k] ?? k);
  if (row.from_status && row.to_status)
    labels.unshift(
      statuses[row.from_status as keyof typeof statuses] +
        " → " +
        statuses[row.to_status as keyof typeof statuses],
    );
  if (row.action === "check" || row.action === "uncheck") labels.push(row.related_id + " 件目");
  if (row.reason) labels.push(row.reason);
  return [actions[row.action] ?? row.action, ...labels].join(" · ");
}

export function Activity(props: { readOnly?: boolean; changed: () => void }) {
  return (
    <main class={styles.page}>
      <h2>アクティビティ</h2>
      <ActivityFeed changed={props.readOnly ? undefined : props.changed} />
    </main>
  );
}

export function ActivityFeed(props: { changed?: () => void }) {
  let serial = 0;
  const [rows, setRows] = createSignal<EventRow[]>([]);
  const [source, setSource] = createSignal("");
  const [item, setItem] = createSignal<EventRow>();
  const [next, setNext] = createSignal<number>();
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  async function load(origin: string, target?: EventRow, before?: number) {
    const request = ++serial;
    setError("");
    setLoading(true);
    setSource(origin);
    setItem(target);
    if (!before) {
      setRows([]);
      setNext(undefined);
    }
    try {
      const result = await api
        .POST("/api/activity", { body: { source: origin, item_id: target?.item_id, before } })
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
      props.changed?.();
      await load(source(), item());
    } catch (e) {
      setError(message(e));
      setLoading(false);
    }
  }
  queueMicrotask(() => void load(""));
  return (
    <div class={styles.page}>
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
        {item() && (
          <Action onClick={() => load(source())}>
            {item()?.kind === "issue" ? "#" + item()?.item_id : item()?.title} ×
          </Action>
        )}
        <Action disabled={loading()} onClick={() => load(source(), item())}>
          更新
        </Action>
      </div>
      <section aria-label="変更履歴">
        {!!rows().length && (
          <div class={styles.scroll} role="region" tabindex={0} aria-label="変更履歴">
            <table aria-label="変更履歴">
              <thead>
                <tr>
                  <th scope="col">日時</th>
                  <th scope="col">操作した人</th>
                  <th scope="col">操作元</th>
                  <th scope="col">対象</th>
                  <th scope="col">変更内容</th>
                  {props.changed && <th scope="col">取り消し</th>}
                </tr>
              </thead>
              <tbody>
                <For each={rows()}>
                  {(row) => (
                    <tr>
                      <td>
                        <time datetime={row.created_at}>
                          {new Date(row.created_at).toLocaleString("ja-JP")}
                        </time>
                      </td>
                      <td>{row.actor_id && <Profile id={row.actor_id} />}</td>
                      <td>{sources[row.source]}</td>
                      <td>
                        {row.item_id && (
                          <Action
                            class={styles.target}
                            title="この項目の履歴に絞る"
                            onClick={() => load(source(), row)}
                          >
                            {iconText(row.title)} <small>{itemLabel(row.kind, row.item_id)}</small>
                          </Action>
                        )}
                      </td>
                      <td>
                        {describe(row)}{" "}
                        {row.item_id &&
                          row.related_id &&
                          ["answer", "review"].includes(row.action) && (
                            <a class={styles.link} href={browserURL("/reviews/" + row.related_id)}>
                              確認 {row.related_id} ↗
                            </a>
                          )}
                      </td>
                      {props.changed && (
                        <td>
                          {row.can_undo && (
                            <Action
                              class={styles.link}
                              disabled={loading()}
                              onClick={() => undo(row)}
                            >
                              取り消す
                            </Action>
                          )}
                        </td>
                      )}
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        )}
        <p role="alert">{error()}</p>
        {loading() ? (
          <p role="status">読み込み中…</p>
        ) : (
          !error() && !rows().length && <p>該当する履歴はありません。</p>
        )}
        {next() && (
          <Action disabled={loading()} onClick={() => load(source(), item(), next())}>
            さらに読み込む
          </Action>
        )}
      </section>
    </div>
  );
}
