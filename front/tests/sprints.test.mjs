import { test } from "node:test";
import assert from "node:assert/strict";
import { sprintAt, choices } from "../src/features/sprints/calendar.ts";

test("年をまたぐ水曜日始まりの週を翌年の S1 にする", () => {
  const settings = { start_day: 3, weeks: 1 };
  const first = { year: 2027, number: 1, start: "2026-12-30", end: "2027-01-05" };
  assert.deepEqual(sprintAt("2026-12-29", settings, 1), first);
  assert.deepEqual(sprintAt("2027-01-01", settings), first);
  assert.equal(sprintAt("2027-01-06", settings).number, 2);
});
test("全曜日で年越しと閏日をまたいでもスプリントに重複や空白がない", () => {
  for (const weeks of [1, 2])
    for (let start_day = 0; start_day < 7; start_day++) {
      const config = { weeks, start_day };
      const rows = choices("2028-01-01", config);
      assert.equal(sprintAt("2028-01-01", config).number, 1);
      rows.forEach((s, i) => {
        assert.equal(new Date(s.start).getUTCDay(), start_day);
        assert.equal(Date.parse(s.end) - Date.parse(s.start), (7 * weeks - 1) * 86400000);
        if (i) {
          const prev = rows[i - 1];
          assert.equal(Date.parse(s.start) - Date.parse(prev.end), 86400000);
          assert.equal(s.number, s.year === prev.year ? prev.number + 1 : 1);
        }
      });
    }
});
