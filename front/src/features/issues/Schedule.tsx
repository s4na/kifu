import { Action } from "../../design/ui";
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

export function Schedule(props: { rows: Item[]; card: (row: Item) => JSX.Element }) {
  const date = today();
  const tomorrow = shift(date, 1);
  function label(key: string) {
    const format = key.slice(0, 4) === date.slice(0, 4) ? dayLabel : fullDayLabel;
    return format.format(new Date(key));
  }
  // 再取得後も同じ ID の行を保ち、ステータス変更時にフォーカスを外さない。
  const issues = createProjection<Item[]>(() => props.rows, []);
  const groups = createMemo(() => {
    const byDay = new Map<string, Item[]>();
    for (const row of issues) {
      const key = row.release_date;
      if (!key) continue;
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key)!.push(row);
    }
    return byDay;
  });
  const days = createMemo(() => [...groups().keys()].sort());
  const start = createMemo(() => days().find((day) => day >= date) ?? days().at(-1) ?? date);
  const section = (key: string) => {
    const rows = groups().get(key)!;
    return (
      <section>
        <h3>
          {key === date && <span class={styles.today}>今日</span>}
          {key === tomorrow && <span>明日</span>}
          <time datetime={key}>{label(key)}</time>
          <small>{rows.length}件</small>
        </h3>
        {rows.map((row) => props.card(row))}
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
      <Action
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
        直近に戻る
      </Action>
      <div
        class={styles.schedule}
        onScroll={updateJump}
        role="region"
        aria-label="リリーススケジュール"
        tabindex={0}
        ref={(el) => {
          scroll = el;
          requestAnimationFrame(() => {
            if (el.isConnected) jump();
          });
        }}
      >
        {days()
          .filter((day) => day < start())
          .map(section)}
        <div
          ref={(el) => {
            anchor = el;
          }}
        >
          {days()
            .filter((day) => day >= start())
            .map(section)}
          {!days().length && <p>リリース日を設定したイシューはありません。</p>}
        </div>
      </div>
    </div>
  );
}
