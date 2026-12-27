import type { Status } from "../../generated/bindings";

export function StatusMark(props: { value: Status }) {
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
