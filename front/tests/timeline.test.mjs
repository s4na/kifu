import { test } from "node:test";
import assert from "node:assert/strict";
import { shift, interval } from "../src/features/issues/timeline.ts";

test("期間の両端を含めてガントチャートの表示範囲で切り取る", () => {
  const start = "2026-12-30";
  assert.equal(shift(start, 7), "2027-01-06");
  assert.equal(shift(start, -7), "2026-12-23");
  assert.equal(shift("2028-02-28", 1), "2028-02-29");
  assert.deepEqual(interval(start, 4, "2026-12-31", "2026-12-31"), { left: "25%", width: "25%" });
  assert.deepEqual(interval(start, 4, "2026-12-01", "2027-01-01"), { left: "0%", width: "75%" });
  assert.deepEqual(interval(start, 4, "2027-01-01", "2027-02-01"), { left: "50%", width: "50%" });
  assert.equal(interval(start, 4, "2027-01-03", "2027-02-01"), undefined);
  assert.equal(interval(start, 4), undefined);
});
