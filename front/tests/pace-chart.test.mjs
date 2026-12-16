import assert from "node:assert/strict";
import { test } from "node:test";
import { completionPace } from "../src/features/dashboard/completion.ts";
import { chartSVG, weeklyLines } from "../src/features/dashboard/chart.ts";

test("週の補助線は今日から7日ごとに、端数の週と月の長さを考慮して配置する", () => {
  const pace = (key) => completionPace([], "2026-12-16", key);
  assert.deepEqual(weeklyLines(pace("2w")), [210]);
  assert.deepEqual(weeklyLines(pace("1m")), [322, 224, 126, 28]);
  for (const key of ["3m", "6m", "1y"]) {
    const result = pace(key);
    const lines = weeklyLines(result);
    assert.equal(lines.length, Math.floor((result.length - 1) / 7));
    assert(lines.every((x, i) => x > 0 && x < (lines[i - 1] ?? 420)));
    if (key !== "1y") assert.equal(lines.length, result.buckets.length - 1);
  }
});
test("大量の完了でも集計単位ごとに棒を描き、SVGにイシュー本文を含めない", () => {
  const item = {
    kind: "issue",
    status: "done",
    completed_at: "2026-12-16T12:00:00",
    title: "private",
  };
  const data = completionPace(Array(50000).fill(item), "2026-12-16", "1y");
  assert.equal(data.recent, 50000);
  const svg = chartSVG(data);
  assert.equal(svg.match(/<rect /g)?.length, 1);
  assert.doesNotMatch(svg, /NaN|Infinity|private/);
});
