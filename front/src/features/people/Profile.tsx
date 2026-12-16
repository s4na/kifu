import { createContext, useContext } from "solid-js";
import type { User } from "../../generated/bindings";
import styles from "./People.module.css";

export const Profiles = createContext<() => Map<string, User>>(() => new Map());

export function Profile(props: { id: string }) {
  const users = useContext(Profiles);
  const person = () => users().get(props.id);
  let tip: HTMLSpanElement;
  function show(e: Event) {
    if (!person()) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    tip.showPopover();
    tip.style.left =
      Math.max(8, Math.min(rect.left, window.innerWidth - tip.offsetWidth - 12)) + "px";
    tip.style.top =
      (rect.bottom + tip.offsetHeight + 12 > window.innerHeight
        ? Math.max(8, rect.top - tip.offsetHeight - 6)
        : rect.bottom + 6) + "px";
  }
  function hide() {
    if (tip?.matches(":popover-open")) tip.hidePopover();
  }
  return (
    <span
      class={styles.profile}
      tabindex={person() ? 0 : undefined}
      onPointerEnter={show}
      onPointerLeave={hide}
      onFocus={show}
      onBlur={hide}
      onClick={(e) => {
        if (person()) {
          e.stopPropagation();
          show(e);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && tip?.matches(":popover-open")) {
          e.preventDefault();
          e.stopPropagation();
          hide();
        }
      }}
    >
      {person()?.nickname ?? props.id}
      {person() && (
        <span
          ref={(el) => {
            tip = el;
          }}
          popover="manual"
          role="tooltip"
          class={styles.tip}
        >
          <strong>{person()?.nickname}</strong>
          {person()?.email && <span>{person()?.email}</span>}
        </span>
      )}
    </span>
  );
}
