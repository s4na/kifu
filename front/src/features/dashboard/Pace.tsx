import { iconText } from "../../design/icons";
import { Action } from "../../design/ui";
import { createMemo, createSignal, For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import { periods, type Period } from "./completion";
import { range } from "./chart";
import { usePace } from "./usePace";
import styles from "./Pace.module.css";

export function Pace(props: { workspace: Workspace; date: string }) {
  const [period, setPeriod] = createSignal<Period>("2w");
  const { result, slow, failed, retry } = usePace(props.workspace.all, () => props.date, period);
  const [selected, setSelected] = createSignal("");
  const pace = () => result()!.pace;
  const change = () => pace().recent - pace().previous;
  const detail = createMemo(() => result()?.pace.buckets.find((row) => row.start === selected()));
  const rows = createMemo(() => {
    const ids = new Set(detail()?.items.map((i) => i.id));
    return ids.size ? props.workspace.all().filter((i) => ids.has(i.id)) : [];
  });
  function indexAt(e: MouseEvent, button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect(),
      count = pace().buckets.length;
    return Math.min(
      count - 1,
      Math.max(0, Math.floor(((e.clientX - rect.left) * count) / rect.width)),
    );
  }
  function step(direction: number) {
    const buckets = pace().buckets;
    let i = buckets.findIndex((row) => row.start === selected());
    if (i === -1 && direction < 0) i = buckets.length;
    for (i += direction; i >= 0 && i < buckets.length; i += direction) {
      if (buckets[i].items.length) {
        setSelected(buckets[i].start);
        break;
      }
    }
  }
  return (
    <section class={styles.pace} aria-label="完了ペース">
      <h3>
        完了ペース<span>{periods[period()].unit}</span>
      </h3>
      <div class={styles.periods} role="group" aria-label="集計期間">
        <For each={Object.keys(periods) as Period[]}>
          {(key) => (
            <Action
              type="button"
              aria-pressed={period() === key ? "true" : "false"}
              onClick={() => {
                if (period() !== key) {
                  setSelected("");
                  setPeriod(key);
                }
              }}
            >
              {periods[key].label}
            </Action>
          )}
        </For>
      </div>
      <div class={styles.plot} aria-busy={result() || failed() ? "false" : "true"}>
        {failed() ? (
          <Action type="button" onClick={retry}>
            グラフを読み込めませんでした。再試行
          </Action>
        ) : result() ? (
          <>
            <div class={styles.summary} aria-live="polite">
              <span>
                <span class={styles.average}>{pace().average}</span> 件 / 日
              </span>
              <span>
                直近{pace().length}日間で {pace().recent} 件<br />
                前の{pace().length}日間比 {change() > 0 ? "+" : ""}
                {change()} 件
              </span>
            </div>
            <Action
              type="button"
              class={styles.chart}
              aria-label="完了したイシューを表示。左右の矢印キーで期間を移動"
              disabled={!pace().recent}
              onMouseMove={(e) => {
                const row = pace().buckets[indexAt(e, e.currentTarget)];
                e.currentTarget.title = range(row) + " 完了 " + row.items.length + "件";
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  step(e.key === "ArrowLeft" ? -1 : 1);
                }
              }}
              onClick={(e) => {
                if (!e.detail) {
                  if (selected()) setSelected("");
                  else step(-1);
                  return;
                }
                const row = pace().buckets[indexAt(e, e.currentTarget)];
                setSelected(row.start === selected() ? "" : row.start);
              }}
            >
              <img src={result()!.url} alt="完了件数の推移" draggable={false} />
            </Action>
          </>
        ) : (
          slow() && <span class={styles.spinner} role="status" aria-label="完了ペースを集計中" />
        )}
      </div>
      {detail() && (
        <div class={styles.detail} data-reveal="">
          <span aria-live="polite">{range(detail()!)} に完了</span>
          <For each={rows()}>
            {(item) => (
              <Action type="button" onClick={() => props.workspace.edit(item)}>
                {iconText(item.title)}
                {item.archived_at ? "（アーカイブ）" : ""}
              </Action>
            )}
          </For>
        </div>
      )}
    </section>
  );
}
