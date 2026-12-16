import { createMemo, createSignal, For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import { completionPace } from "./completion";
import styles from "./Pace.module.css";

export function Pace(props: { workspace: Workspace; date: string }) {
  const pace = createMemo(() => completionPace(props.workspace.all(), props.date));
  const [selected, setSelected] = createSignal("");
  const detail = createMemo(() => pace().days.find((row) => row.day === selected()));
  const change = () => pace().recent - pace().previous;
  const label = (date: string) => date.slice(5).replace("-", "/");
  return (
    <section class={styles.pace} aria-label="完了ペース">
      <h3>
        完了ペース<span>直近14日間</span>
      </h3>
      <div class={styles.summary}>
        <span>
          <strong>{pace().average}</strong> 件 / 日
        </span>
        <span>
          直近7日間で {pace().recent} 件<br />
          前の7日間比 {change() > 0 ? "+" : ""}
          {change()} 件
        </span>
      </div>
      <div class={styles.chart}>
        <For each={pace().days}>
          {(row, index) => {
            const description = label(row.day) + " 完了 " + row.items.length + "件";
            return (
              <button
                type="button"
                aria-label={description}
                title={description}
                aria-pressed={selected() === row.day ? "true" : "false"}
                disabled={!row.items.length}
                data-week={index() < 7 ? "previous" : "current"}
                onClick={() => setSelected(selected() === row.day ? "" : row.day)}
              >
                <span>{row.items.length || ""}</span>
                <i style={{ height: (row.items.length / pace().peak) * 76 + "px" }} />
              </button>
            );
          }}
        </For>
      </div>
      <div class={styles.axis}>
        <span>{label(pace().days[0].day)}</span>
        <span>{label(pace().days[7].day)}</span>
        <span>今日</span>
      </div>
      {detail() && (
        <div class={styles.detail}>
          <b>{label(detail()!.day)} に完了</b>
          <For each={detail()!.items}>
            {(item) => (
              <button type="button" onClick={() => props.workspace.edit(item)}>
                {item.title}
                {item.archived_at ? "（アーカイブ）" : ""}
              </button>
            )}
          </For>
        </div>
      )}
    </section>
  );
}
