import type { Item } from "../../generated/bindings";
import styles from "./Sprint.module.css";

export function PlannedDates(props: { item?: Item; compact?: boolean }) {
  const label = (day?: string) => (props.compact && day ? day.split("-").join("/") : day);
  const end = () =>
    props.compact && props.item?.planned_start?.slice(0, 4) === props.item?.planned_end?.slice(0, 4)
      ? props.item?.planned_end?.slice(5).replace("-", "/")
      : label(props.item?.planned_end);
  return (
    props.item?.planned_start && (
      <div class={styles.dates}>
        {!props.compact && "予定 "}
        <time datetime={props.item.planned_start}>{label(props.item.planned_start)}</time> 〜{" "}
        <time datetime={props.item.planned_end}>{end()}</time>
      </div>
    )
  );
}
