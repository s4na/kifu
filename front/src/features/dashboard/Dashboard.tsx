import type { JSX } from "@solidjs/web";
import { browserURL } from "../../app/route";
import { Pace } from "./Pace";
import { createMemo, createSignal, onCleanup, For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import type { Item } from "../../generated/bindings";
import { kinds, statuses, priorities as priorityLabels } from "../../app/items";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { Gantt } from "../issues/Gantt";
import { totalHours } from "../issues/effort";
import { Profile } from "../people/Profile";
import { Action, Icon, ViewTabs } from "../../design/ui";
import { today } from "../sprints/calendar";
import { deadline, priorities, todayPlan } from "./priorities";
import { levels, sections, summarize, type Level } from "./strategy";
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

const modes = [
  { key: "dashboard", title: "いまやること" },
  { key: "schedule", title: "全体スケジュール" },
];
function preference<T extends string>(key: string, values: readonly T[], fallback: T) {
  let initial = fallback;
  try {
    const saved = localStorage.getItem(key);
    initial = values.find((value) => value === saved) ?? fallback;
  } catch {
    // Storage can be disabled by the browser.
  }
  const [value, setValue] = createSignal<T>(() => initial);
  function select(next: T | null) {
    if (!next) return;
    setValue(() => next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Switching still works for the current page.
    }
  }
  return [value, select] as const;
}

export function Dashboard(props: { workspace: Workspace; add: JSX.Element }) {
  const ws = props.workspace;
  const [mode, selectMode] = preference(
    "kifu.dashboard.mode",
    modes.map((m) => m.key),
    "dashboard",
  );
  const [level, selectLevel] = preference<Level>("kifu.dashboard.level", levels, "issue");
  const [date, setDate] = createSignal(today());
  const updateDate = () => setDate(today());
  const clock = window.setInterval(updateDate, 30000);
  window.addEventListener("focus", updateDate);
  onCleanup(() => {
    clearInterval(clock);
    window.removeEventListener("focus", updateDate);
  });
  const summaries = createMemo(() => summarize(ws.all(), date()));
  const rows = createMemo(() =>
    [...summaries().values()].filter((row) => row.item.kind === level() && !row.item.archived_at),
  );
  const groups = createMemo(() =>
    priorities(
      rows().map((row) => row.display),
      date(),
    ),
  );
  const original = (item: Item) => summaries().get(item.id)?.item ?? item;
  const derived = (item: Item) => !!item.planned_start && !original(item).planned_start;
  function period(item: Item) {
    if (!item.planned_start || !item.planned_end) return "日程未定";
    return (
      (derived(item) ? "配下から集計 " : "") +
      shortDate(item.planned_start, date()) +
      (item.planned_end === item.planned_start ? "" : " 〜 " + shortDate(item.planned_end, date()))
    );
  }
  const describe = (item: Item) =>
    [derived(item) && period(item), timing(item, date())].filter(Boolean).join(" · ");
  const edit = (item: Item) => ws.edit(original(item));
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
            <Action
              data-reveal={index() === limit ? "" : undefined}
              type="button"
              class={styles.row}
              onClick={() => (group.review ? ws.openReviews(item.id) : edit(item))}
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
                  {describe(item)}
                </span>
              )}
            </Action>
          )}
        </For>
        {group.rows.length > limit && (
          <Action
            class={styles.more}
            aria-expanded={expanded() ? "true" : "false"}
            onClick={() => setExpanded(!expanded())}
          >
            {expanded() ? "折りたたむ" : "もっと見る"}
          </Action>
        )}
      </section>
    );
  }
  function Chart(props: { items: Item[] }) {
    return (
      <section class={styles.group}>
        <h3>作業計画</h3>
        {props.items.length ? (
          <Gantt rows={props.items} edit={edit} label={kinds[level()]} derived={derived} />
        ) : (
          <p>作業予定期間または期限を設定すると、ここにガントチャートが表示されます。</p>
        )}
      </section>
    );
  }

  function Strategy() {
    const grouped = createMemo(() => sections(rows(), date()));
    return (
      <div class={styles.layout}>
        {mode() === "schedule" && (
          <Chart
            items={rows()
              .map((row) => row.display)
              .filter((item) => item.planned_start || item.due)}
          />
        )}
        <For each={grouped()} fallback={<p>{kinds[level()]}はありません。</p>}>
          {(group) => (
            <section class={styles.group}>
              <h3>
                {group.title}
                <small>{group.rows.length}件</small>
              </h3>
              <For each={group.rows}>
                {(row) => (
                  <a class={styles.row} href={browserURL("/" + row.item.kind + "s/" + row.item.id)}>
                    <span class={styles.copy}>
                      <span>{row.item.title}</span>
                      <small class={styles.stats}>
                        {row.item.parent_id && names().has(row.item.parent_id) ? (
                          <span>{names().get(row.item.parent_id)}</span>
                        ) : null}
                        <span>
                          {row.total
                            ? "イシュー " + row.done + "/" + row.total + "件完了"
                            : "イシューなし"}
                        </span>
                        {row.working > 0 && <span>進行中 {row.working}件</span>}
                        {row.late > 0 && (
                          <span data-late="true">期限・リリース日超過 {row.late}件</span>
                        )}
                      </small>
                    </span>
                    <span
                      class={styles.date}
                      data-late={
                        row.end && row.end < date() && (!row.total || row.done < row.total)
                          ? "true"
                          : undefined
                      }
                    >
                      {period(row.display)}
                    </span>
                  </a>
                )}
              </For>
            </section>
          )}
        </For>
      </div>
    );
  }

  function Focus() {
    return (
      <div class={styles.layout}>
        <For each={current() ? [current()!] : []}>
          {(item) => (
            <section class={styles.current}>
              <h3>今やっていること</h3>
              <Action class={styles.row} onClick={() => edit(item)}>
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
                  {describe(item)}
                </span>
              </Action>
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
    );
  }

  function Planning() {
    const open = createMemo(() =>
      rows()
        .map((row) => row.display)
        .filter((i) => i.status !== "done"),
    );
    const planned = createMemo(() => open().filter((i) => i.planned_start || i.due));
    const late = createMemo(() => groups().urgent.filter((i) => deadline(i)! < date()));
    const releases = createMemo(() =>
      open()
        .filter((i) => i.release_date && i.release_date >= date())
        .sort((a, b) => a.release_date!.localeCompare(b.release_date!)),
    );
    const workload = createMemo(() => {
      const rows = ws.active("issue").flatMap((i) => i.assignments ?? []);
      const byUser = new Map<string, typeof rows>();
      for (const row of rows) {
        const assignments = byUser.get(row.user);
        if (assignments) assignments.push(row);
        else byUser.set(row.user, [row]);
      }
      return [...byUser]
        .map(([user, assignments]) => ({ user, hours: totalHours(assignments) }))
        .sort((a, b) => b.hours - a.hours);
    });
    return (
      <div class={styles.layout}>
        <Chart items={planned()} />
        <Group
          title="期限・リリース日を過ぎた作業"
          rows={late()}
          empty="遅れている作業はありません。"
        />
        <Group title="リリース予定" rows={releases()} empty="リリース予定はありません。" />
        <section class={styles.group}>
          <h3>担当者別の実績工数（完了分を含む）</h3>
          {!workload().length && <p>実績工数はまだ入力されていません。</p>}
          <For each={workload()}>
            {(row) => (
              <div class={styles.row}>
                <Profile id={row.user} />
                <span>{row.hours} h</span>
              </div>
            )}
          </For>
        </section>
        <Group
          title="作業予定期間・期限が未設定"
          rows={open().filter((i) => !i.planned_start && !i.due)}
          empty="すべての作業に日程が設定されています。"
        />
      </div>
    );
  }
  return (
    <main class={styles.home} data-mode={mode()}>
      <header>
        <div>
          <h2>今日</h2>
          <time datetime={date()}>{dayLabel.format(new Date(date()))}</time>
        </div>
        {props.add}
      </header>
      <p role="alert">{ws.error()}</p>
      <Tabs value={mode()} onValueChange={selectMode}>
        <ViewTabs items={modes} selected={mode()} mode={mode()} />
        <div class={styles.levels} role="group" aria-label="表示単位">
          {levels.map((key) => (
            <Action
              aria-pressed={key === level() ? "true" : "false"}
              onClick={() => selectLevel(key)}
            >
              {kinds[key]}
            </Action>
          ))}
        </div>
        <TabsPanel value="dashboard">
          {mode() === "dashboard" && (level() === "issue" ? <Focus /> : <Strategy />)}
        </TabsPanel>
        <TabsPanel value="schedule">
          {mode() === "schedule" && (level() === "issue" ? <Planning /> : <Strategy />)}
        </TabsPanel>
      </Tabs>
      <a href={browserURL("/issues")}>
        <Icon name="list" />
        すべてのイシューを見る
      </a>
    </main>
  );
}
