import type { JSX } from "@solidjs/web";
import type { Item } from "../../generated/bindings";
import { today } from "../sprints/calendar";
import styles from "./IssuePanel.module.css";

export function Schedule(props: { rows: Item[]; card: (row: Item, day: string) => JSX.Element }) {
  const date = today();
  const groups = new Map<string, Item[]>([[date, []]]);
  for (const row of props.rows) {
    const days = new Set([row.due, row.resume_date].filter((d): d is string => !!d));
    if (!days.size) days.add("期限なし");
    for (const key of days) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
  }
  const days = [...groups.keys()].sort();
  const section = (key: string) => {
    const rows = groups.get(key)!;
    return (
      <section>
        <h3>
          {key === date ? "今日　" : ""}
          {key} · {rows.length}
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
          {days.some((key) => key < date) ? "↑ 上にスクロールすると過去の予定を表示" : ""}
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
        {days.filter((day) => day < date).map(section)}
        <div
          ref={(el) => {
            anchor = el;
          }}
        >
          {days.filter((day) => day >= date).map(section)}
          {!props.rows.length && <p>該当するイシューはありません。</p>}
        </div>
      </div>
    </>
  );
}
