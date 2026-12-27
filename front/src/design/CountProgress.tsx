import styles from "./CountProgress.module.css";

export function CountProgress(props: {
  label: string;
  done: number;
  total: number;
  layout?: "stacked" | "inline" | "compact";
  empty?: string;
  bindCount?: (element: HTMLSpanElement) => void;
}) {
  const stacked = () => (props.layout ?? "stacked") === "stacked";
  const percent = () => Math.floor((props.done * 100) / props.total);
  return (
    <>
      {props.total > 0 ? (
        <span
          class={styles.progress}
          data-layout={props.layout ?? "stacked"}
          role="progressbar"
          aria-label={props.label}
          aria-valuemin={0}
          aria-valuenow={props.done}
          aria-valuemax={props.total}
          aria-valuetext={`${props.total}件中${props.done}件完了（${percent()}%）`}
        >
          <span class={styles.count} ref={props.bindCount}>
            {props.done} / {props.total}
            {stacked() && "件"}
          </span>
          {stacked() && <strong>{percent()}%</strong>}
          <span class={styles.track}>
            <span
              class={styles.fill}
              style={{ transform: `scaleX(${props.done / props.total})` }}
            />
          </span>
        </span>
      ) : (
        props.empty !== "" && <small>{props.empty ?? "—"}</small>
      )}
    </>
  );
}
