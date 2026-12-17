import assert from "node:assert/strict";
import { test } from "node:test";
import { exceptionOn, monthDays, setRange } from "../src/features/calendar/month.ts";

test("日曜を先頭にして月初と月末を配置する", () => {
  assert.equal(monthDays("2027-02").offset, 1);
  assert.equal(monthDays("2027-08").offset, 0);
  assert.equal(monthDays("2027-05").offset, 6);
  assert.equal(monthDays("2028-02").dates.at(-1), "2028-02-29");
  assert.equal(monthDays("2027-02").dates.length, 28);
});

test("年をまたぐ連休の中で1日だけ出勤日にして解除できる", () => {
  const original = { holidays: ["2026-12-29..2027-01-03"], open: null };
  const date = "2027-01-01";
  const changed = setRange(original, date, date, "open");
  assert.deepEqual(changed, {
    holidays: ["2026-12-29..2026-12-31", "2027-01-02..2027-01-03"],
    open: [date],
  });
  assert.equal(exceptionOn(changed, date), "open");
  assert.equal(exceptionOn(setRange(changed, date, date), date), undefined);
  assert.equal(exceptionOn(original, date), "holidays");
});

test("期間指定は重なる例外日だけを置き換える", () => {
  const c = { holidays: ["2028-02-28..2028-03-01"], open: ["2028-03-02..2028-03-04"] };
  assert.deepEqual(setRange(c, "2028-02-29", "2028-03-03", "holidays"), {
    holidays: ["2028-02-28", "2028-02-29..2028-03-03"],
    open: ["2028-03-04"],
  });
});
