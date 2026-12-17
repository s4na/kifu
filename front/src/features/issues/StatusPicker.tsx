import { Select, SelectTrigger, SelectContent, SelectItem, SelectList } from "@ui-sdk/solid/select";
import { statuses } from "../../app/items";
import type { Status } from "../../generated/bindings";
import styles from "./StatusPicker.module.css";

function Mark(props: { value: Status }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
    >
      <circle
        cx="8"
        cy="8"
        r="6.5"
        stroke-dasharray={props.value === "backlog" ? "2 2" : undefined}
        fill={props.value === "done" ? "currentColor" : "none"}
      />
      {props.value === "in_progress" && (
        <path fill="currentColor" stroke="none" d="M8 3.5a4.5 4.5 0 0 1 0 9Z" />
      )}
      {props.value === "waiting" && <path d="M6.5 5.5v5m3-5v5" />}
      {props.value === "done" && <path stroke="white" d="m4.8 8 2.1 2.2 4.4-4.6" />}
    </svg>
  );
}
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
        <Mark value={props.value} />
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
        <Mark value={props.value} />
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
              <Mark value={v} />
              {statuses[v]}
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  );
}
