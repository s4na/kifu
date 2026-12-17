import { browserURL } from "../../app/route";
import { Pace } from "./Pace";
import { createMemo, createSignal, onCleanup, For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import type { Item } from "../../generated/bindings";
import { statuses, priorities as priorityLabels } from "../../app/items";
import { Action, Icon } from "../../design/ui";
import { today } from "../sprints/calendar";
import { deadline, priorities, todayPlan } from "./priorities";
import styles from "./Dashboard.module.css";

const dayLabel = new Intl.DateTimeFormat("ja-JP", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
});
function shortDate(day: string, date: string) {
  if (day === date) return "今日";
  return (day.slice(0, 4) === date.slice(0, 4) ? day.slice(5) : day).replaceAll("-", "/");
}
function timing(item: Item, date: string) {
  const labels = [];
  if (item.priority) labels.push("優先度 " + priorityLabels[item.priority]);
  if (item.resume_date) labels.push("再開予定 " + shortDate(item.resume_date, date));
  if (!item.resume_date && item.planned_start && item.planned_start > date)
    labels.push("開始 " + shortDate(item.planned_start, date));
  if (item.due)
    labels.push(
      item.due < date
        ? "期限切れ " + shortDate(item.due, date)
        : "期限 " + shortDate(item.due, date),
    );
  if (item.release_date) labels.push("リリース " + shortDate(item.release_date, date));
  return (
    labels.join(" · ") ||
    (item.planned_start === date ? "今日から" : item.planned_end === date ? "今日まで" : "")
  );
}

export function Dashboard(props: { workspace: Workspace }) {
  const ws = props.workspace;
  const [date, setDate] = createSignal(today());
  const updateDate = () => setDate(today());
  const clock = window.setInterval(updateDate, 30000);
  window.addEventListener("focus", updateDate);
  onCleanup(() => {
    clearInterval(clock);
    window.removeEventListener("focus", updateDate);
  });
  const groups = createMemo(() => priorities(ws.all(), date()));
  const [showPace, setShowPace] = createSignal(false);
  const plan = createMemo(() => todayPlan(groups(), date(), ws.lastIssue()));
  const current = () => plan().current;
  const next = () => plan().next;
  const names = createMemo(() => new Map(ws.all().map((i) => [i.id, i.title])));
  const reviews = createMemo(() =>
    ws
      .active("issue")
      .filter((i) => ws.pending(i.id) > 0)
      .sort((a, b) => ws.pending(b.id) - ws.pending(a.id) || a.id - b.id),
  );

  function Group(group: {
    title: string;
    rows: Item[];
    empty: string;
    review?: boolean;
    compact?: boolean;
  }) {
    const [expanded, setExpanded] = createSignal(false);
    const limit = 5;
    return (
      <section class={styles.group}>
        <h3>{group.title}</h3>
        <For
          each={expanded() ? group.rows : group.rows.slice(0, limit)}
          fallback={<p>{group.empty}</p>}
        >
          {(item, index) => (
            <button
              data-reveal={index() === limit ? "" : undefined}
              type="button"
              class={styles.row}
              onClick={() => (group.review ? ws.openReviews(item.id) : ws.edit(item))}
            >
              <span class={styles.copy}>
                <span>{item.title}</span>
                {!group.compact && (
                  <small>
                    {[
                      names().get(item.parent_id ?? 0),
                      item.status && statuses[item.status],
                      item.todos?.length
                        ? "Todo " +
                          item.todos.filter((t) => t.done).length +
                          "/" +
                          item.todos.length
                        : "",
                    ]
                      .filter(Boolean)
                      .join("　")}
                  </small>
                )}
              </span>
              {!group.review && (
                <span
                  class={styles.date}
                  data-late={(deadline(item) ?? "9999-12-31") < date() ? "true" : undefined}
                >
                  {timing(item, date())}
                </span>
              )}
            </button>
          )}
        </For>
        {group.rows.length > limit && (
          <button
            class={styles.more}
            aria-expanded={expanded() ? "true" : "false"}
            onClick={() => setExpanded(!expanded())}
          >
            {expanded() ? "折りたたむ" : "もっと見る"}
          </button>
        )}
      </section>
    );
  }
  return (
    <main class={styles.home}>
      <header>
        <div>
          <h2>今日</h2>
          <time datetime={date()}>{dayLabel.format(new Date(date()))}</time>
        </div>
        {!ws.config().read_only && (
          <Action icon="plus" variant="primary" onClick={() => ws.edit({ kind: "issue" })}>
            イシューを追加
          </Action>
        )}
      </header>
      <p role="alert">{ws.error()}</p>
      <div class={styles.layout}>
        <For each={current() ? [current()!] : []}>
          {(item) => (
            <section class={styles.current}>
              <h3>今やっていること</h3>
              <button class={styles.row} onClick={() => ws.edit(item)}>
                <span class={styles.copy}>
                  <strong>{item.title}</strong>
                  {item.todos?.some((t) => !t.done) && (
                    <span>次のTodo　{item.todos?.find((t) => !t.done)?.title}</span>
                  )}
                  {!!item.todos?.length && (
                    <small>
                      Todo {item.todos!.filter((t) => t.done).length}/{item.todos!.length}
                    </small>
                  )}
                </span>
                <span
                  class={styles.date}
                  data-late={(deadline(item) ?? "9999-12-31") < date() ? "true" : undefined}
                >
                  {timing(item, date())}
                </span>
              </button>
            </section>
          )}
        </For>
        {(next().length > 0 || !current()) && (
          <Group
            title={current() ? "このあと" : "今日の予定"}
            rows={next()}
            empty="今日の予定はありません。"
          />
        )}
        {reviews().length > 0 && (
          <Group title="未確認の依頼" rows={reviews()} compact review empty="" />
        )}
        <div class={styles.other}>
          <details>
            <summary>今後の予定</summary>
            <Group
              title="次の予定"
              rows={groups().upcoming}
              compact
              empty="次の予定はありません。"
            />
            {groups().unscheduled.length > 0 && (
              <Group title="日程未定の「やる」" rows={groups().unscheduled} empty="" />
            )}
          </details>
          <details onToggle={(e) => setShowPace(e.currentTarget.open)}>
            <summary>完了ペース</summary>
            {showPace() && <Pace workspace={ws} date={date()} />}
          </details>
        </div>
      </div>
      <a href={browserURL("/issues")}>
        <Icon name="list" />
        すべてのイシューを見る
      </a>
    </main>
  );
}
