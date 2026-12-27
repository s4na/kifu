import { personalViews } from "../features/views/personal";
import { PersonalTabs } from "../features/views/PersonalTabs";
import { createMemo, createSignal, Show } from "solid-js";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { modes, statuses } from "../app/items";
import type { Assignment, Calendar, Config, Item, Mode, Status } from "../generated/bindings";
import { MonthCard } from "../features/calendar/MonthCard";
import { Assignments } from "../features/editor/Assignments";
import { IssuePanel } from "../features/issues/IssuePanel";
import { nextSort, type Sort } from "../features/issues/sort";
import { StatusPicker } from "../features/issues/StatusPicker";
import { shift } from "../features/issues/timeline";
import { Profile, Profiles } from "../features/people/Profile";
import { today } from "../features/sprints/calendar";
import { PlannedDates } from "../features/sprints/PlannedDates";
import { ViewScope } from "../features/views/scoped";
import { Action, Check, Dialog, ViewTabs } from "./ui";
import styles from "./catalog.module.css";
import ui from "./components.module.css";

const users = [
  "ＸＸＸ　ＸＸ",
  "Ｘ　ＸＸ",
  "XXXXXXXXXX XXXXXXX",
  "ＸＸＸＸ　ＸＸＸ",
  "ＸＸ　ＸＸＸ",
].map((nickname, index) => ({
  id: "sample" + index,
  nickname,
  email: nickname.normalize("NFKC").toLowerCase().replace(" ", ".") + "@example.invalid",
}));
const profiles = new Map(users.map((user) => [user.id, user]));
const members = users.map((u) => u.id);
const config: Config = {
  workspace: "team",
  read_only: true,
  me: members[0],
  mode: "demo",
  query: "",
  review_platforms: [],
  directory: { users, teams: [{ id: "design", name: "制作", members }], groups: [] },
};
const tabs = Object.entries(modes).map(([key, title]) => ({ key, title, mode: key }));
const states = Object.keys(statuses) as Status[];

function samples(): Item[] {
  const now = today();
  return [
    "検索履歴を残す",
    "ヘルプの見出しを整理する",
    "検索結果の表示を調整する",
    "公開前の文言を確認する",
    "利用ガイドを公開する",
  ].map((title, n) => {
    const assignments = [{ user: members[n % members.length], actual_hours: n }];
    return {
      id: 101 + n,
      version: 1,
      kind: "issue",
      title,
      status: states[n],
      project_title:
        n === 0 ? undefined : n === 2 ? "サイト内検索とカテゴリ別絞り込みの改善" : "ヘルプセンター",
      assignments,
      effort: assignments,
      tags: [n % 2 ? "文言" : "画面"],
      todos:
        n === 2
          ? [
              { title: "件数を表示する", done: true },
              { title: "余白を調整する", done: false },
            ]
          : [],
      planned_start: shift(now, 5 - n * 2),
      planned_end: shift(now, 8 - n * 2),
      due: shift(now, 8 - n * 2),
      release_date: shift(now, 8 - n * 2),
      updated_at: shift(now, -n) + "T09:00:00Z",
    };
  });
}
function value(item: Item, column: Sort["column"]) {
  switch (column) {
    case "order":
      return item.id;
    case "status":
      return states.indexOf(item.status!);
    case "assignments":
      return profiles.get(item.assignments![0].user)?.nickname;
    case "hours":
      return item.assignments![0].actual_hours;
    case "todos":
      return item.todos?.filter((t) => t.done).length;
    default:
      return item[column];
  }
}

function Views() {
  const example = personalViews({
    screen: "projects",
    config,
    items: [],
    current: { title: "", scope: "", mode: "list", query: "" },
  })!;
  const rows = samples();
  const [settings] = createSignal(config),
    [error] = createSignal(""),
    [reordering] = createSignal(false);
  const [tab, setTab] = createSignal("list"),
    [details, setDetails] = createSignal(false),
    [tag, setTag] = createSignal(""),
    [sort, setSort] = createSignal<Sort>(),
    [selected, setSelected] = createSignal<Item>();
  let dialog!: HTMLDialogElement;
  const issues = createMemo(() => {
    const visible = rows.filter((i) => !tag() || i.tags?.includes(tag()));
    const s = sort();
    if (!s) return visible;
    return visible.sort(
      (a, b) =>
        String(value(a, s.column)).localeCompare(String(value(b, s.column)), "ja", {
          numeric: true,
        }) * (s.direction === "ascending" ? 1 : -1),
    );
  });
  return (
    <>
      <h2 id="views">プロジェクトのビュー</h2>
      <Tabs
        value={example.value().key}
        onValueChange={(key) => {
          if (key && key !== example.value().key) example.choose(key);
        }}
      >
        <PersonalTabs model={example} />
        <TabsPanel value={example.value().key}>{example.value().title}</TabsPanel>
      </Tabs>
      <h2>イシューのビュー</h2>
      <p>
        タブをドラッグして並べ替えたり、タイトルを押して詳細を確認したりできます。架空のデータを使っているので、実際のイシューには影響しません。
      </p>
      <Tabs value={tab()} onValueChange={setTab}>
        <ViewTabs group="design" items={tabs} selected={tab()} mode={tab()} />
        <div class={ui.bar}>
          {(tab() === "list" || tab() === "kanban") && (
            <>
              <Check label="詳細を表示" checked={details()} change={setDetails} />
              詳細を表示
            </>
          )}
          {tag() && (
            <Action icon="close" onClick={() => setTag("")}>
              {tag()} の絞り込みを解除
            </Action>
          )}
        </div>
        {tabs.map((i) => (
          <TabsPanel value={i.key}>
            {tab() === i.key && (
              <IssuePanel
                workspace={{
                  config: settings,
                  mode: () => i.key as Mode,
                  showDetails: details,
                  issues,
                  all: issues,
                  sort,
                  sortBy: async (column) => {
                    setSort(nextSort(sort(), column));
                    return true;
                  },
                  select: (title) => setTag(title),
                  edit: (item) => {
                    setSelected(rows.find((row) => row.id === item.id));
                    dialog.showModal();
                  },
                  query: () => "",
                  error,
                  pending: () => 0,
                  openReviews: () => undefined,
                  orderScope: "issues",
                  reorder: async () => undefined,
                  reordering,
                  refresh: async () => undefined,
                  handleWriteError: async () => undefined,
                  paging: {
                    next: () => 0,
                    busy: () => false,
                    failed: () => false,
                    more: async () => undefined,
                  },
                }}
              />
            )}
          </TabsPanel>
        ))}
      </Tabs>
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="イシューの詳細"
        closeInHeader
      >
        <Show when={selected()} keyed>
          {(item) => (
            <>
              <small>{item.project_title ?? "プロジェクト未設定"}</small>
              <h2>{item.title}</h2>
              <p>
                {statuses[item.status!]} · 担当者 <Profile id={item.assignments![0].user} />
              </p>
              <PlannedDates item={item} />
            </>
          )}
        </Show>
      </Dialog>
    </>
  );
}

export function CatalogViews() {
  const [status, setStatus] = createSignal<Status>("in_progress"),
    [scope, setScope] = createSignal("personal"),
    [rows, setRows] = createSignal<Assignment[]>([
      { user: members[0], actual_hours: 2 },
      { user: members[2], actual_hours: 1 },
    ]);
  const [month, setMonth] = createSignal(today().slice(0, 7));
  const [calendar, setCalendar] = createSignal<Calendar>({
    id: 1,
    version: 1,
    name: "営業日",
    closed: "06",
    japan: false,
    holidays: [],
    open: [],
  });
  return (
    <Profiles value={() => profiles}>
      <h2 id="editor">ステータス・担当者・共有範囲</h2>
      <div class={styles.controls}>
        <StatusPicker label="ステータスの選択" value={status()} change={setStatus} />
        {states.map((s) => (
          <StatusPicker label="ステータス" readOnly value={s} change={setStatus} />
        ))}
      </div>
      <div class={styles.grid}>
        <Assignments users={members} rows={rows()} change={setRows} />
        <ViewScope config={config} value={scope()} fixed={false} change={setScope} />
      </div>
      <Views />
      <h2 id="calendar">営業日カレンダー</h2>
      <div class={styles.month}>
        <MonthCard
          calendar={calendar()}
          month={month()}
          go={setMonth}
          editing
          patch={(changes) => setCalendar((c) => ({ ...c, ...changes }))}
        />
      </div>
    </Profiles>
  );
}
