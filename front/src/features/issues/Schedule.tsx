import type { JSX } from "@solidjs/web";
import { createMemo, createProjection } from "solid-js";
import type { Item } from "../../generated/bindings";
import { today } from "../sprints/calendar";
import styles from "./IssuePanel.module.css";

const dayLabel = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "UTC",
});
const undated = "期限なし";

export function Schedule(props: { rows: Item[]; card: (row: Item, day: string) => JSX.Element }) {
  const date = today();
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
          {key === undated ? undated : <time datetime={key}>{dayLabel.format(new Date(key))}</time>}
          {key === date && <span class={styles.today}>今日</span>}
          <small>{rows.length}件</small>
        </h3>
        {rows.map((row) => props.card(row, key))}
      </section>
    );
  };
  let scroll: HTMLDivElement, anchor: HTMLDivElement;
  function jump() {
    scroll.scrollTop = anchor.offsetTop;
  }
  return (
    <>
      <div class={styles.scheduleBar}>
        <span>
          {days().some((key) => key < date) ? "↑ 上にスクロールすると過去の予定を表示" : ""}
        </span>
        <button onClick={jump}>今日に戻る</button>
      </div>
      <div
        class={styles.schedule}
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
    </>
  );
}
