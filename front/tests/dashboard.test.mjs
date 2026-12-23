import assert from "node:assert/strict";
import { test } from "node:test";
import { progressRows } from "../src/features/dashboard/progressRows.ts";
import { dailyLists, priorities, todayPlan } from "../src/features/dashboard/priorities.ts";
import {
  issuePath,
  sections,
  summarize,
  todayContext,
} from "../src/features/dashboard/strategy.ts";
const date = "2026-12-16";
const issue = (id, fields) => ({ kind: "issue", status: "todo", id, ...fields });
test("期限とリリース日の早い順に一度だけ表示し、完了・アーカイブを除く", () => {
  const items = [
    issue(1, { due: date }),
    issue(2, { due: "2026-12-20", release_date: "2026-12-14", status: "in_progress" }),
    issue(3, { release_date: date }),
    issue(4, { due: date, status: "done" }),
    issue(5, { archived_at: date, due: date }),
    issue(6, { kind: "project" }),
  ];
  const groups = priorities(items, date);
  assert.deepEqual(
    groups.urgent.map((i) => i.id),
    [2, 1, 3],
  );
  assert.equal(Object.values(groups).flat().length, 3);
});
test("作業中と期間内を優先し、次の期限と日程未定を分ける", () => {
  const a = issue(1, { planned_start: date, planned_end: date, due: "2026-12-18" });
  const b = issue(2, { status: "in_progress" });
  const c = issue(3, { release_date: "2026-12-19" });
  const d = issue(4, {});
  assert.deepEqual(priorities([a, b, c, d, issue(5, { status: "backlog" })], date), {
    urgent: [],
    working: [a, b],
    upcoming: [c],
    unscheduled: [d],
  });
  assert.deepEqual(priorities([a, b, c], "2026-12-19").urgent, [a, c]);
});

test("再開までは次の予定に載せ、期限が先なら休止中でも優先する", () => {
  const paused = issue(1, {
    status: "in_progress",
    planned_start: date,
    planned_end: "2026-12-20",
    resume_date: "2026-12-18",
  });
  const waiting = issue(2, { status: "waiting", resume_date: date });
  const urgent = issue(3, { resume_date: "2026-12-20", release_date: date });
  const earlier = issue(4, { due: "2026-12-17" });
  assert.deepEqual(priorities([paused, waiting, urgent, earlier], date), {
    urgent: [urgent],
    working: [waiting],
    upcoming: [earlier, paused],
    unscheduled: [],
  });
  assert.deepEqual(priorities([paused], "2026-12-19").working, [paused]);
});

test("今日の予定は再開前でも期限が来たものを含め、期限順に並べてから進行中の作業を続ける", () => {
  const paused = issue(1, { status: "in_progress", due: date, resume_date: "2026-12-20" });
  const first = issue(2, { status: "in_progress", due: date });
  const last = issue(3, { status: "in_progress" });
  const later = issue(4, { planned_start: "2026-12-17", planned_end: "2026-12-19" });
  const groups = priorities([paused, first, last, later], date);
  assert.deepEqual(todayPlan(groups), [paused, first, last]);
  assert.deepEqual(groups.upcoming, [later]);
});

test("下位の日程を親へ集計し、明示した期間と元のデータを保つ", () => {
  const items = [
    { kind: "initiative", id: 1 },
    { kind: "project", id: 2, parent_id: 1 },
    issue(3, { parent_id: 2 }),
    issue(4, { parent_id: 3, planned_start: "2026-12-01", planned_end: "2026-12-18" }),
    issue(5, { parent_id: 2, release_date: "2026-12-25", status: "done" }),
    issue(6, { parent_id: 2, due: "2027-02-01", archived_at: date }),
  ];
  const rows = summarize(items, date);
  assert.equal(rows.get(3).display.planned_start, "2026-12-01");
  assert.equal(rows.get(1).display.planned_end, "2026-12-25");
  assert.equal(rows.get(2).total, 3);
  assert.equal(rows.get(1).done, 1);
  assert.equal(items[2].planned_start, undefined);
  items[1].planned_start = date;
  items[1].planned_end = date;
  const explicit = summarize(items, date);
  assert.equal(explicit.get(2).display, items[1]);
  assert.equal(explicit.get(1).display.planned_start, date);
  assert.equal(explicit.get(1).display.planned_end, date);
});
test("アーカイブした親をまたいで集計し、遅れ・未定・完了を分ける", () => {
  const rows = summarize(
    [
      { kind: "project", id: 1 },
      issue(2, { parent_id: 1, archived_at: date }),
      issue(3, { parent_id: 2, due: "2026-12-10", release_date: "2026-12-11" }),
      { kind: "project", id: 4 },
      { kind: "project", id: 5 },
      issue(6, { parent_id: 5, status: "done", due: "2026-12-01" }),
    ],
    date,
  );
  assert.equal(rows.get(1).late, 1);
  assert.equal(rows.get(1).total, 1);
  assert.equal(rows.get(1).display.planned_end, "2026-12-11");
  assert.deepEqual(
    sections([rows.get(4), rows.get(5), rows.get(1)], date).map((g) =>
      g.rows.map((r) => r.item.id),
    ),
    [[1], [4], [5]],
  );
});

test("今日のイシューから所属先をたどり、重複を除いて登場順に並べる", () => {
  const initiative = { id: 1, kind: "initiative", title: "読書体験" };
  const shelf = { id: 2, kind: "project", title: "本棚", parent_id: 1 };
  const search = { id: 3, kind: "project", title: "検索", parent_id: 1 };
  const parent = issue(4, { title: "表示", parent_id: 2 });
  const child = issue(5, { parent_id: 4 });
  const standalone = issue(6, {});
  const other = issue(7, { parent_id: 3 });
  const all = [
    initiative,
    shelf,
    search,
    parent,
    child,
    standalone,
    other,
    { id: 8, kind: "project" },
  ];
  const summaries = summarize(all, date);
  const result = todayContext([other, child, parent, standalone], summaries);
  assert.deepEqual(result.projects, [search, shelf]);
  assert.deepEqual(result.initiatives, [initiative]);
  assert.equal(issuePath(child, summaries), "本棚 › 表示");
  assert.equal(issuePath(parent, summaries), "本棚");
  assert.equal(issuePath(standalone, summaries), "");
  assert.equal(issuePath(issue(9, { parent_id: 1 }), summaries), "");
  assert.equal(
    issuePath(
      child,
      summarize([...all.filter((i) => i.id !== 4), { ...parent, archived_at: date }], date),
    ),
    "本棚",
  );
});

test("予定と確認依頼を候補や待ちから除き、候補は一覧順、完了分は現地の完了日時順に並べる", () => {
  const items = [
    issue(3, {}),
    issue(2, {}),
    issue(1, {}),
    issue(4, { status: "waiting" }),
    issue(5, { status: "waiting", resume_date: date }),
    issue(6, { due: "2026-12-20" }),
    issue(7, {}),
    issue(8, { status: "waiting" }),
    ...["00:00", "23:59"].map((time, index) =>
      issue(9 + index, { status: "done", completed_at: new Date(date + "T" + time).toISOString() }),
    ),
    issue(11, { status: "done", completed_at: "2026-12-15T23:59" }),
  ];
  const lists = dailyLists(items, priorities(items, date), date, (id) =>
    Number(id === 7 || id === 8),
  );
  assert.deepEqual(
    lists.candidates.map((i) => i.id),
    [3, 2, 1],
  );
  assert.deepEqual(
    lists.waiting.map((i) => i.id),
    [4],
  );
  assert.deepEqual(
    lists.completed.map((i) => i.id),
    [10, 9],
  );
});

test("進捗実績はサブイシューを現在の所属先で日別に一度だけ数え、最近動いた順に並べる", () => {
  const summaries = summarize(
    [
      { id: 1, kind: "initiative" },
      { id: 2, kind: "project", parent_id: 1 },
      { id: 3, kind: "project", parent_id: 1 },
      issue(4, { parent_id: 3 }),
      issue(5, {
        parent_id: 4,
        status: "done",
        completed_at: date + "T00:15:00",
        archived_at: date,
      }),
      issue(6, { parent_id: 2 }),
      { id: 7, kind: "project" },
    ],
    date,
  );
  const days = [date, "2026-12-15"];
  const changes = [
    { item_id: 5, created_at: date + "T00:15:00", action: "move", to_status: "done" },
    { item_id: 5, created_at: date + "T00:10:00", action: "check" },
    { item_id: 6, created_at: "2026-12-15T23:45:00", action: "check" },
    { item_id: 6, created_at: date + "T12:00:00", action: "edit", fields: ["todos"] },
    {
      item_id: 4,
      created_at: date + "T12:00:00",
      action: "edit",
      fields: ["todos", "todo_completed"],
    },
    { item_id: 4, created_at: "2026-12-14T23:45:00", action: "check" },
  ];
  const projects = progressRows(summaries, "project", days, changes);
  assert.deepEqual(
    projects.map((row) => row.summary.item.id),
    [3, 2, 7],
  );
  assert.equal(projects[0].cells.get(date).size, 2);
  assert.equal(projects[0].total, 2);
  assert.equal(projects[2].cells.size, 0);
  const [goal] = progressRows(summaries, "initiative", days, changes);
  assert.equal(goal.total, 3);
  assert.deepEqual(
    [...goal.cells].map(([day, items]) => [day, ...[...items].map((i) => i.id)]),
    [
      [date, 5, 4],
      ["2026-12-15", 6],
    ],
  );
});
