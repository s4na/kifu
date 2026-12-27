import { Select, SelectTrigger, SelectContent, SelectItem, SelectList } from "@ui-sdk/solid/select";
import { statuses } from "../../app/items";
import type { Status } from "../../generated/bindings";
import styles from "./StatusPicker.module.css";
import { StatusMark } from "./StatusMark";

export function StatusPicker(props: {
  value: Status;
  label: string;
  issueId?: number;
  iconOnly?: boolean;
  readOnly?: boolean;
  change: (value: Status) => void;
}) {
  if (props.readOnly) {
    const label = statuses[props.value];
    return (
      <span class={styles.staticStatus} title={label} aria-label={props.label + "、" + label}>
        <StatusMark value={props.value} />
        {!props.iconOnly && label}
      </span>
    );
  }
  return (
    <Select<Status>
      value={props.value}
      onValueChange={(v) => {
        if (v && v !== props.value) props.change(v);
      }}
    >
      <SelectTrigger
        class={styles.trigger}
        data-issue-status={props.issueId ? props.issueId + "-" + props.value : undefined}
        data-icon-only={props.iconOnly || undefined}
        title={props.iconOnly ? statuses[props.value] : undefined}
        aria-label={props.iconOnly ? props.label + "、" + statuses[props.value] : props.label}
        type="button"
      >
        <StatusMark value={props.value} />
        {!props.iconOnly && (
          <>
            {statuses[props.value]}
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" />
            </svg>
          </>
        )}
      </SelectTrigger>
      <SelectContent class={styles.menu}>
        <SelectList>
          {(Object.keys(statuses) as Status[]).map((v) => (
            <SelectItem value={v} class={styles.option}>
              <StatusMark value={v} />
              {statuses[v]}
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  );
}
