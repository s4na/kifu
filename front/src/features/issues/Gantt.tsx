import { iconText } from "../../design/icons";
import { Action } from "../../design/ui";
import { createMemo, createSignal } from "solid-js";
import type { Item } from "../../generated/bindings";
import { today } from "../sprints/calendar";
import { tree } from "./tree";
import { interval, offset, shift } from "./timeline";
import styles from "./Gantt.module.css";

const count = 28;
export function Gantt(props: {
  rows: Item[];
  label?: string;
  derived?: (item: Item) => boolean;
  edit: (item: Item) => void;
}) {
  const now = today();
  let grid: HTMLDivElement;
  function show(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "0001-01-01" || date > "9999-12-01") return;
    setStart(date);
    grid.scrollLeft = 0;
  }
  const [start, setStart] = createSignal(shift(now, -3));
  const days = createMemo(() => Array.from({ length: count }, (_, i) => shift(start(), i)));
  const index = (date: string) => offset(start(), date);
  const marker = (date: string) => ((index(date) + 0.5) * 100) / count + "%";
  const visible = (date: string) => index(date) >= 0 && index(date) < count;
  function move(n: number) {
    show(shift(start(), n));
  }
  function row(item: Item, depth: number) {
    const bar = () => interval(start(), count, item.planned_start, item.planned_end);
    const period = item.planned_start
      ? (props.derived?.(item) ? "配下から集計 " : "") +
        item.planned_start +
        " 〜 " +
        item.planned_end
      : "";
    const due = item.due;
    return (
      <div class={styles.row}>
        <Action
          class={styles.name}
          style={{ "padding-left": `calc(${1 + Math.min(depth, 5)} * var(--s3))` }}
          onClick={() => props.edit(item)}
        >
          <span>
            {depth > 0 ? "└ " : ""}
            {iconText(item.title)}
          </span>
          {(period || due) && (
            <small>
              {period}
              {due ? "　期限 " + due : ""}
            </small>
          )}
        </Action>
        <div class={styles.track}>
          {visible(now) && <i class={styles.today} style={{ left: marker(now) }} />}
          {bar() && (
            <Action
              class={styles.bar}
              data-done={item.status === "done" ? "yes" : "no"}
              style={bar()}
              title={period}
              aria-label={item.title + " の作業予定期間"}
              onClick={() => props.edit(item)}
            />
          )}
          {due && visible(due) && (
            <Action
              class={styles.due}
              style={{ left: marker(due) }}
              title={"期限 " + due}
              aria-label={item.title + " の期限 " + due}
              onClick={() => props.edit(item)}
            />
          )}
        </div>
      </div>
    );
  }
  return (
    <div class={styles.gantt}>
      <div class={styles.tools}>
        <Action aria-label="前の週" onClick={() => move(-7)}>
          ‹
        </Action>
        <Action onClick={() => show(shift(now, -3))}>今日</Action>
        <Action aria-label="次の週" onClick={() => move(7)}>
          ›
        </Action>
        <input
          type="date"
          aria-label="表示開始日"
          min="0001-01-01"
          max="9999-12-01"
          value={start()}
          onChange={(e) => {
            if (e.currentTarget.value && e.currentTarget.validity.valid)
              show(e.currentTarget.value);
          }}
        />
        <span>〜 {days()[count - 1]}</span>
        <span class={styles.key}>━ 作業予定　◆ 期限</span>
      </div>
      <div
        ref={(el) => {
          grid = el;
        }}
        class={styles.grid}
        tabindex={0}
        role="region"
        aria-label="ガントチャート"
        style={{ "--days": count }}
      >
        <div class={styles.head}>
          <div>{props.label ?? "イシュー"}</div>
          <div class={styles.days}>
            {days().map((date) => (
              <time datetime={date} title={date} aria-current={date === now ? "date" : undefined}>
                <span>
                  {date.slice(8) === "01" || date === start()
                    ? Number(date.slice(5, 7)) + "月"
                    : "日月火水木金土"[new Date(date).getUTCDay()]}
                </span>
                {Number(date.slice(8))}
              </time>
            ))}
          </div>
        </div>
        {!props.rows.length && <p>該当する{props.label ?? "イシュー"}はありません。</p>}
        {tree(props.rows).map(({ item, depth }) => row(item, depth))}
      </div>
    </div>
  );
}
