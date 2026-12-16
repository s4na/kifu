import assert from "node:assert/strict";
import { test } from "node:test";
import { completionPace } from "../src/features/dashboard/completion.ts";
const done = (day, extra = {}) => ({
  kind: "issue",
  status: "done",
  completed_at: day + "T00:10:00",
  ...extra,
});
test("年をまたぐ14日間を現地の日付で区切り、完了後のアーカイブを数える", () => {
  const result = completionPace(
    [
      done("2025-12-21"),
      done("2025-12-22"),
      done("2025-12-28"),
      done("2025-12-29"),
      done("2026-01-04", { archived_at: "2026-01-04" }),
      done("2026-01-04", { parent_id: 1 }),
      done("2026-01-04", { status: "todo" }),
      done("2026-01-04", { kind: "project" }),
      done("2026-01-05"),
    ],
    "2026-01-04",
  );
  assert.equal(result.days.length, 14);
  assert.equal(result.previous, 2);
  assert.equal(result.recent, 3);
  assert.equal(result.average, "0.4");
  assert.equal(result.peak, 2);
  assert.equal(result.days[13].items.length, 2);
});
test("完了がない週もグラフを表示できる", () => {
  const result = completionPace([], "2026-03-01");
  assert.equal(result.average, "0.0");
  assert.equal(result.recent, 0);
  assert(result.peak > 0);
});
