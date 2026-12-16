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
  assert.equal(result.buckets.length, 14);
  assert.equal(result.previous, 1);
  assert.equal(result.recent, 5);
  assert.equal(result.average, "0.4");
  assert.equal(result.peak, 2);
  assert.equal(result.buckets[13].items.length, 2);
});
test("完了がない週もグラフを表示できる", () => {
  const result = completionPace([], "2026-03-01");
  assert.equal(result.average, "0.0");
  assert.equal(result.recent, 0);
  assert(result.peak > 0);
});
test("月末と閏年をまたいでも全期間を重複なく集計し、直前の同じ日数と比較する", () => {
  for (const [period, length, count] of [
    ["2w", 14, 14],
    ["1m", 31, 31],
    ["3m", 91, 13],
    ["6m", 183, 27],
    ["1y", 366, 12],
  ]) {
    const end = "2024-03-31";
    const rows = Array.from({ length: length * 2 + 1 }, (_, i) =>
      done(new Date(Date.parse(end) - i * 86400000).toISOString().slice(0, 10)),
    );
    const result = completionPace(rows, end, period);
    assert.equal(result.length, length);
    assert.equal(result.buckets.length, count);
    assert.equal(result.previous, length);
    assert.equal(result.recent, length);
    assert.equal(result.average, "1.0");
    assert.equal(new Set(result.buckets.flatMap((b) => b.items)).size, length);
    assert.equal(result.buckets.at(-1).end, end);
  }
});
test("短い月の末日から1年間を月ごとに表示する", () => {
  const { buckets } = completionPace([], "2024-02-29", "1y");
  assert.equal(buckets[0].start, "2023-03-01");
  assert.equal(buckets.at(-1).start, "2024-01-30");
  assert.equal(buckets.at(-1).end, "2024-02-29");
});

test("年間の完了が少なくても平均をゼロと表示しない", () => {
  assert.equal(completionPace([done("2026-01-01")], "2026-12-16", "1y").average, "0.003");
});
