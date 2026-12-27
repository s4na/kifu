import { iconText } from "../../design/icons";
import type { JSX } from "@solidjs/web";
import { browserURL } from "../../app/route";
import { AsyncContent } from "../../app/AsyncContent";
import { createMemo, createSignal, lazy, onCleanup, For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import type { Item } from "../../generated/bindings";
import { kinds, statuses } from "../../app/items";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { totalHours } from "../issues/effort";
import { Profile } from "../people/Profile";
import { Action, Icon, ViewTabs } from "../../design/ui";
import { today } from "../sprints/calendar";
import { dailyLists, deadline, priorities, todayPlan } from "./priorities";
import { issuePath, levels, sections, summarize, todayContext, type Level } from "./strategy";
import { shortDate, timing, todayColumns } from "./labels";
import { StatusMark } from "../issues/StatusMark";
import { TodoProgress } from "../issues/TodoProgress";
import list from "./Today.module.css";
import styles from "./Dashboard.module.css";

function IssueProgress(props: { item: Item }) {
  return (
    <>
      <span class={list.state}>
        {props.item.status && (
          <>
            <StatusMark value={props.item.status} />
            {statuses[props.item.status]}
          </>
        )}
      </span>
      <TodoProgress item={props.item} empty="" />
    </>
  );
}

const Pace = lazy(() => import("./Pace"), { export: "Pace" });
const Gantt = lazy(() => import("../issues/Gantt"), { export: "Gantt" });

const dayLabel = new Intl.DateTimeFormat("ja-JP", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
});
const densities = ["compact", "standard"] as const;
const modes = [
  { key: "dashboard", title: "今日やること" },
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
  const [density, selectDensity] = preference("kifu.dashboard.density", densities, "compact");
  const dense = () => mode() === "dashboard" && density() === "compact";
  const [date, setDate] = createSignal(today());
  const updateDate = () => setDate(today());
  const clock = window.setInterval(updateDate, 30000);
  window.addEventListener("focus", updateDate);
  onCleanup(() => {
    clearInterval(clock);
    window.removeEventListener("focus", updateDate);
  });
  const summaries = createMemo(() => summarize(ws.all(), date()));
  const activeLevel = () => (mode() === "dashboard" ? "issue" : level());
  const rows = createMemo(() =>
    [...summaries().values()].filter(
      (row) => row.item.kind === activeLevel() && !row.item.archived_at,
    ),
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
  const describe = (item: Item) => timing(item, date(), derived(item) ? period(item) : undefined);
  const edit = (item: Item) => ws.edit(original(item));
  const [showPace, setShowPace] = createSignal(false);
  const issues = createMemo(() => todayPlan(groups()));
  const context = createMemo(() => todayContext(issues(), summaries()));
  const names = createMemo(() => new Map(ws.all().map((i) => [i.id, i.title])));
  const reviews = createMemo(() =>
    ws
      .active("issue")
      .filter((i) => ws.pending(i.id) > 0)
      .sort((a, b) => ws.pending(b.id) - ws.pending(a.id) || a.id - b.id),
  );

  const lists = createMemo(() => dailyLists(ws.active("issue"), groups(), date(), ws.pending));

  function SummaryLink(props: { item: Item }) {
    const row = () => summaries().get(props.item.id)!;
    return (
      <a class={styles.row} href={browserURL("/" + props.item.kind + "s/" + props.item.id)}>
        <span class={styles.copy}>
          <span>{iconText(props.item.title)}</span>
          <small>{names().get(props.item.parent_id ?? 0)}</small>
        </span>
        <small class={styles.stats}>
          <span>
            {row().total ? "イシュー " + row().done + "/" + row().total + "件完了" : "イシューなし"}
          </span>
          <span>{row().working > 0 && "進行中 " + row().working + "件"}</span>
          <span data-late="true">
            {row().late > 0 && "期限・リリース日超過 " + row().late + "件"}
          </span>
        </small>
        <span
          class={styles.date}
          data-late={
            row().end && row().end < date() && (!row().total || row().done < row().total)
              ? "true"
              : undefined
          }
        >
          {period(row().display)}
        </span>
      </a>
    );
  }

  function Group(group: {
    title: string;
    rows: Item[];
    empty: string;
    today?: boolean;
    review?: boolean;
    count?: boolean;
    hideStatus?: boolean;
  }) {
    const [expanded, setExpanded] = createSignal(false);
    const limit = () => (dense() ? 20 : 5);
    return (
      <section class={styles.group}>
        <h3>
          {group.title}
          {(group.today || group.review || group.count) && <small>{group.rows.length}件</small>}
        </h3>
        {mode() === "dashboard" && group.rows[0]?.kind === "issue" && (
          <div class={list.columns}>
            {todayColumns(group.rows, group.review, group.hideStatus).map((label) => (
              <span>{label}</span>
            ))}
          </div>
        )}
        <For
          each={expanded() ? group.rows : group.rows.slice(0, limit())}
          fallback={<p>{group.empty}</p>}
        >
          {(item, index) =>
            item.kind !== "issue" ? (
              <SummaryLink item={item} />
            ) : (
              <Action
                data-reveal={index() === limit() ? "" : undefined}
                type="button"
                class={mode() === "dashboard" ? list.entry : styles.row}
                onClick={() => (group.review ? ws.openReviews(item.id) : edit(item))}
              >
                {mode() === "dashboard" ? (
                  <>
                    <span class={list.title}>{iconText(item.title)}</span>
                    <span class={list.path}>{issuePath(item, summaries()) || "—"}</span>
                    <span class={list.meta}>
                      {!group.hideStatus && (
                        <span class={list.status}>
                          <IssueProgress item={item} />
                        </span>
                      )}
                      {group.review ? (
                        <span class={list.timing}>未確認 {ws.pending(item.id)}件</span>
                      ) : (
                        item.status !== "done" && (
                          <span class={list.timing}>
                            {describe(item).map((label) => (
                              <span data-late={label.late || undefined}>{label.text}</span>
                            ))}
                          </span>
                        )
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    <span class={styles.copy}>
                      <span>{iconText(item.title)}</span>
                    </span>
                    <small class={styles.context}>
                      <span>{names().get(item.parent_id ?? 0)}</span>
                      <IssueProgress item={item} />
                    </small>
                    <span
                      class={styles.date}
                      data-late={(deadline(item) ?? "9999-12-31") < date() ? "true" : undefined}
                    >
                      {describe(item)
                        .map((label) => label.text)
                        .join(" · ")}
                    </span>
                  </>
                )}
              </Action>
            )
          }
        </For>
        {group.rows.length > limit() && (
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
          <AsyncContent>
            <Gantt rows={props.items} edit={edit} label={kinds[level()]} derived={derived} />
          </AsyncContent>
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
        <Chart
          items={rows()
            .map((row) => row.display)
            .filter((item) => item.planned_start || item.due)}
        />
        <For each={grouped()} fallback={<p>{kinds[level()]}はありません。</p>}>
          {(group) => (
            <section class={styles.group}>
              <h3>
                {group.title}
                <small>{group.rows.length}件</small>
              </h3>
              <For each={group.rows}>{(row) => <SummaryLink item={row.item} />}</For>
            </section>
          )}
        </For>
      </div>
    );
  }

  function Focus() {
    return (
      <div class={styles.layout}>
        <Group title="今日の予定" rows={issues()} today empty="今日の予定はありません。" />
        {reviews().length > 0 && (
          <Group title="未確認の依頼" rows={reviews()} hideStatus review empty="" />
        )}
        {lists().candidates.length > 0 && (
          <Group title="今日進める候補" rows={lists().candidates} count empty="" />
        )}
        {lists().completed.length > 0 && (
          <Group title="今日完了したイシュー" rows={lists().completed} count empty="" />
        )}
        <div class={styles.other}>
          {(context().projects.length > 0 || context().initiatives.length > 0) && (
            <details>
              <summary>今日の予定に関連するプロジェクト・目標</summary>
              {context().projects.length > 0 && (
                <Group title="プロジェクト" rows={context().projects} today empty="" />
              )}
              {context().initiatives.length > 0 && (
                <Group title="目標" rows={context().initiatives} today empty="" />
              )}
            </details>
          )}
          {lists().waiting.length > 0 && (
            <details>
              <summary>
                {statuses.waiting}（{lists().waiting.length}件）
              </summary>
              <Group title="予定のないイシュー" rows={lists().waiting} empty="" />
            </details>
          )}
          <details>
            <summary>今後の予定</summary>
            <Group
              title="次の予定"
              rows={groups().upcoming}
              hideStatus
              empty="次の予定はありません。"
            />
          </details>
          <details onToggle={(e) => setShowPace(e.currentTarget.open)}>
            <summary>完了ペース</summary>
            {showPace() && (
              <AsyncContent>
                <Pace workspace={ws} date={date()} />
              </AsyncContent>
            )}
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
      const rows = ws.active("issue").flatMap((i) => i.effort ?? []);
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
    <main
      class={styles.home}
      data-mode={mode()}
      data-density={mode() === "dashboard" ? density() : undefined}
    >
      <header>
        <div>
          <h2>今日</h2>
          <time datetime={date()}>{dayLabel.format(new Date(date()))}</time>
        </div>
        {props.add}
      </header>
      <p role="alert">{ws.error()}</p>
      <Tabs value={mode()} onValueChange={selectMode}>
        <div class={styles.toolbar}>
          <ViewTabs
            group="today"
            user={ws.config().me}
            items={modes}
            selected={mode()}
            mode={mode()}
          />
          {mode() === "dashboard" && (
            <div class={styles.levels} role="group" aria-label="表示密度">
              {densities.map((key) => (
                <Action
                  aria-pressed={key === density() ? "true" : "false"}
                  onClick={() => selectDensity(key)}
                >
                  {key === "compact" ? "コンパクト" : "標準"}
                </Action>
              ))}
            </div>
          )}
        </div>
        <TabsPanel value="dashboard">{mode() === "dashboard" && <Focus />}</TabsPanel>
        <TabsPanel value="schedule">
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
