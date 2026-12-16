import type { Item } from "../../generated/bindings";
import styles from "./Sprint.module.css";

export function PlannedDates(props: { item?: Item }) {
  return (
    props.item?.planned_start && (
      <div class={styles.dates}>
        予定 <time datetime={props.item.planned_start}>{props.item.planned_start}</time> 〜{" "}
        <time datetime={props.item.planned_end}>{props.item.planned_end}</time>
      </div>
    )
  );
}
