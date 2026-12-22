import { createEffect, createMemo, createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Item } from "../../generated/bindings";
import { kinds, statuses } from "../../app/items";
import { browserURL } from "../../app/route";
import { iconText } from "../../design/icons";
import { Action, Dialog } from "../../design/ui";
import { shift } from "../issues/timeline";
import { isProgress, progressRows, type Change, type Group } from "./progressRows";
import type { Summary } from "./strategy";
import dashboard from "./Dashboard.module.css";
import styles from "./Progress.module.css";

async function history(first: string, signal: AbortSignal) {
  const since = Date.parse(first + "T00:00:00");
  const changes: Change[] = [];
  let before: number | undefined;
  do {
    const page = await api.POST("/api/activity", { body: { before }, signal }).then(unwrap);
    for (const event of page.activities ?? []) {
      if (Date.parse(event.created_at) < since) return changes;
      if (isProgress(event)) changes.push(event);
    }
    before = page.next;
  } while (before && !signal.aborted);
  return changes;
}

export function Progress(props: { date: string; summaries: Map<number, Summary> }) {
  let dialog: HTMLDialogElement;
  const [detail, setDetail] = createSignal<{ title: string; issues: Item[] }>();
  const [level, setLevel] = createSignal<Group>("project");
  const [changes, setChanges] = createSignal<Change[]>();
  const [error, setError] = createSignal("");
  const [attempt, retry] = createSignal(0);
  const days = createMemo(() => Array.from({ length: 14 }, (_, i) => shift(props.date, -i)));
  createEffect(
    () => ({ first: days()[13], summaries: props.summaries, attempt: attempt() }),
    ({ first }) => {
      const controller = new AbortController();
      setChanges(undefined);
      setError("");
      history(first, controller.signal).then(
        (events) => {
          if (!controller.signal.aborted) setChanges(events);
        },
        (err) => {
          if (!controller.signal.aborted) setError(message(err));
        },
      );
      return () => controller.abort();
    },
  );
  const rows = createMemo(() => progressRows(props.summaries, level(), days(), changes() ?? []));
  return (
    <>
      <div class={dashboard.levels} role="group" aria-label="実績の表示単位">
        {(["project", "initiative"] as const).map((key) => (
          <Action aria-pressed={key === level() ? "true" : "false"} onClick={() => setLevel(key)}>
            {kinds[key]}
          </Action>
        ))}
      </div>
      <p class={styles.note}>
        直近14日間のステータス変更とTODO完了を、イシューごとに1日1件まで数えます。件数を押すと内訳を確認できます。
      </p>
      {error() && (
        <p role="alert">
          {error()} <Action onClick={() => retry((n) => n + 1)}>再試行</Action>
        </p>
      )}
      {!changes() && !error() && <p role="status">実績を読み込んでいます…</p>}
      {changes() &&
        (rows().length ? (
          <div class={styles.scroll}>
            <table aria-label={kinds[level()] + "別の進捗実績"}>
              <thead>
                <tr>
                  <th scope="col">
                    {kinds[level()]}
                    <span>現在の完了数 / 全件数</span>
                  </th>
                  <For each={days()}>
                    {(day) => (
                      <th scope="col" data-today={day === props.date ? "yes" : "no"}>
                        {day.slice(5).replace("-", "/")}
                        <span>
                          {day === props.date
                            ? "今日"
                            : "日月火水木金土"[new Date(day).getUTCDay()]}
                        </span>
                      </th>
                    )}
                  </For>
                </tr>
              </thead>
              <tbody>
                <For each={rows()}>
                  {({ summary, cells }) => (
                    <tr>
                      <th scope="row">
                        <a href={browserURL("/" + summary.item.kind + "s/" + summary.item.id)}>
                          {iconText(summary.item.title)}
                        </a>
                        {summary.total ? (
                          <>
                            <progress
                              aria-label={summary.item.title + " の完了状況"}
                              value={summary.done}
                              max={summary.total}
                            />
                            <span>
                              {summary.done} / {summary.total} 件
                              {summary.working ? "　作業中 " + summary.working + " 件" : ""}
                            </span>
                          </>
                        ) : (
                          <span>イシューなし</span>
                        )}
                      </th>
                      <For each={days()}>
                        {(day) => {
                          const issues = [...(cells.get(day) ?? [])];
                          return (
                            <td data-today={day === props.date ? "yes" : "no"}>
                              {issues.length > 0 && (
                                <Action
                                  class={styles.count}
                                  data-many={issues.length > 1 ? "yes" : "no"}
                                  label={
                                    summary.item.title +
                                    " " +
                                    day +
                                    " " +
                                    issues.length +
                                    "件の内訳"
                                  }
                                  onClick={() => {
                                    setDetail({ title: summary.item.title + "　" + day, issues });
                                    dialog.showModal();
                                  }}
                                  title={issues.map((i) => i.title).join("\n")}
                                >
                                  {issues.length}
                                </Action>
                              )}
                            </td>
                          );
                        }}
                      </For>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        ) : (
          <p>表示できる{kinds[level()]}がありません。</p>
        ))}
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="進捗実績の内訳"
        class={styles.detail}
      >
        <h2>{detail()?.title}</h2>
        <p>現在のステータス</p>
        <For each={detail()?.issues ?? []}>
          {(issue) => (
            <a href={browserURL("/issues/" + issue.id)}>
              {iconText(issue.title)}
              <span>{issue.status && statuses[issue.status]}</span>
            </a>
          )}
        </For>
      </Dialog>
    </>
  );
}
