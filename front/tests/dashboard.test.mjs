import assert from "node:assert/strict";
import { test } from "node:test";
import { priorities } from "../src/features/dashboard/priorities.ts";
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
