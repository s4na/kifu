import { createEffect, createMemo, createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Item } from "../../generated/bindings";
import { kinds, statuses } from "../../app/items";
import { browserURL } from "../../app/route";
import { iconText } from "../../design/icons";
import { Action, Dialog } from "../../design/ui";
import { shift } from "../issues/timeline";
import { isProgress, progressRows, type Change, type Group } from "./progressRows";
import { summarize, type Summary } from "./strategy";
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

async function loadProgress(date: string, summaries: Map<number, Summary>, signal: AbortSignal) {
  const changes = await history(shift(date, -13), signal);
  // Dashboard results omit unfinished archived issues, including intermediate parents.
  const missingIssue = changes.some(({ item_id }) => item_id && !summaries.has(item_id));
  const missingParent = [...summaries.values()].some(
    ({ item }) => item.parent_id && !summaries.has(item.parent_id),
  );
  if (!missingIssue && !missingParent) return { changes, summaries };
  const archived = (mode: string) =>
    api.POST("/api/browse", { body: { mode, query: "archived:true" }, signal }).then(unwrap);
  const [issues, parents] = await Promise.all([archived("progress"), archived("navigation")]);
  const items = [...summaries.values()].map((row) => row.item);
  for (const item of [...issues.items, ...parents.items]) {
    if (!summaries.has(item.id)) items.push(item);
  }
  return { changes, summaries: summarize(items, date) };
}

export function Progress(props: { date: string; summaries: Map<number, Summary> }) {
  let dialog: HTMLDialogElement;
  const [detail, setDetail] = createSignal<{ title: string; issues: Item[] }>();
  const [level, setLevel] = createSignal<Group>("project");
  const [data, setData] = createSignal<Awaited<ReturnType<typeof loadProgress>>>();
  const [error, setError] = createSignal("");
  const [attempt, retry] = createSignal(0);
  const days = createMemo(() => Array.from({ length: 14 }, (_, i) => shift(props.date, -i)));
  createEffect(
    () => ({ date: props.date, summaries: props.summaries, attempt: attempt() }),
    ({ date, summaries }) => {
      const controller = new AbortController();
      setData(undefined);
      setError("");
      loadProgress(date, summaries, controller.signal).then(
        (result) => {
          if (!controller.signal.aborted) setData(result);
        },
        (err) => {
          if (!controller.signal.aborted) setError(message(err));
        },
      );
      return () => controller.abort();
    },
  );
  const rows = createMemo(() => {
    const result = data();
    return result ? progressRows(result.summaries, level(), days(), result.changes) : [];
  });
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
        緑の長さは、全体のうちその日にステータス変更やTODO完了があったイシューの割合です。バーを押すと内訳を確認できます。
      </p>
      {error() && (
        <p role="alert">
          {error()} <Action onClick={() => retry((n) => n + 1)}>再試行</Action>
        </p>
      )}
      {!data() && !error() && <p role="status">実績を読み込んでいます…</p>}
      {data() &&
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
                  {({ summary, cells, total }) => (
                    <tr>
                      <th scope="row">
                        <a href={browserURL("/" + summary.item.kind + "s/" + summary.item.id)}>
                          {iconText(summary.item.title)}
                        </a>
                        <span>
                          {summary.done} / {summary.total} 件
                          {summary.working ? "　作業中 " + summary.working + " 件" : ""}
                        </span>
                      </th>
                      <For each={days()}>
                        {(day) => {
                          const issues = [...(cells.get(day) ?? [])];
                          const ratio = `${issues.length} / ${total} 件`;
                          const title = `${summary.item.title}　${day}　${ratio}`;
                          return (
                            <td data-today={day === props.date ? "yes" : "no"}>
                              {issues.length > 0 && (
                                <Action
                                  class={styles.count}
                                  label={title + "の内訳"}
                                  onClick={() => {
                                    setDetail({ title, issues });
                                    dialog.showModal();
                                  }}
                                  title={[ratio, ...issues.map((i) => i.title)].join("\n")}
                                >
                                  <span
                                    aria-hidden="true"
                                    class={styles.bar}
                                    style={{
                                      "--step": 100 / Math.min(total, 10) + "%",
                                      "--share": (100 * issues.length) / total + "%",
                                    }}
                                  />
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
