import type { JSX } from "@solidjs/web";
import { createMemo, createProjection } from "solid-js";
import type { Item } from "../../generated/bindings";
import { shift } from "./timeline";
import { today } from "../sprints/calendar";
import styles from "./IssuePanel.module.css";

const dayOptions: Intl.DateTimeFormatOptions = {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
};
const dayLabel = new Intl.DateTimeFormat("ja-JP", dayOptions);
const fullDayLabel = new Intl.DateTimeFormat("ja-JP", { ...dayOptions, year: "numeric" });
const undated = "期限なし";

export function Schedule(props: { rows: Item[]; card: (row: Item, day: string) => JSX.Element }) {
  const date = today();
  const tomorrow = shift(date, 1);
  function label(key: string) {
    const format = key.slice(0, 4) === date.slice(0, 4) ? dayLabel : fullDayLabel;
    return format.format(new Date(key));
  }
  // 再取得後も同じ ID の行を保ち、ステータス変更時にフォーカスを外さない。
  const issues = createProjection<Item[]>(() => props.rows, []);
  const groups = createMemo(() => {
    const byDay = new Map<string, Item[]>([[date, []]]);
    for (const row of issues) {
      const days = new Set([row.due, row.resume_date].filter((d): d is string => !!d));
      if (!days.size) days.add(undated);
      for (const key of days) {
        if (!byDay.has(key)) byDay.set(key, []);
        byDay.get(key)!.push(row);
      }
    }
    return byDay;
  });
  const days = createMemo(() => [...groups().keys()].sort());
  const section = (key: string) => {
    const rows = groups().get(key)!;
    return (
      <section>
        <h3>
          {key === date && <span class={styles.today}>今日</span>}
          {key === tomorrow && <span>明日</span>}
          {key === undated ? undated : <time datetime={key}>{label(key)}</time>}
          <small>{rows.length}件</small>
        </h3>
        {rows.map((row) => props.card(row, key))}
      </section>
    );
  };
  let scroll: HTMLDivElement, anchor: HTMLDivElement, back: HTMLButtonElement;
  function updateJump() {
    back.hidden = Math.abs(scroll.scrollTop - anchor.offsetTop) < 40;
  }
  function jump() {
    scroll.scrollTop = anchor.offsetTop;
    updateJump();
  }
  return (
    <div class={styles.frame}>
      <button
        class={styles.jump}
        hidden
        ref={(el) => {
          back = el;
        }}
        onClick={() => {
          jump();
          scroll.focus({ preventScroll: true });
        }}
      >
        今日に戻る
      </button>
      <div
        class={styles.schedule}
        onScroll={updateJump}
        role="region"
        aria-label="スケジュール"
        tabindex={0}
        ref={(el) => {
          scroll = el;
          requestAnimationFrame(() => {
            if (el.isConnected) jump();
          });
        }}
      >
        {days()
          .filter((day) => day < date)
          .map(section)}
        <div
          ref={(el) => {
            anchor = el;
          }}
        >
          {days()
            .filter((day) => day >= date)
            .map(section)}
          {!props.rows.length && <p>該当するイシューはありません。</p>}
        </div>
      </div>
    </div>
  );
}
