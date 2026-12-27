import { createContext, createUniqueId, onCleanup, useContext } from "solid-js";
import type { User } from "../../generated/bindings";
import styles from "./People.module.css";

export const Profiles = createContext<() => Map<string, User>>(() => new Map());

export function Profile(props: { id: string }) {
  const users = useContext(Profiles);
  const person = () => users().get(props.id);
  const tipId = createUniqueId();
  let tip: HTMLSpanElement;
  function position() {
    if (!tip?.matches(":popover-open")) return;
    const rect = tip.parentElement!.getBoundingClientRect();
    const viewport = document.documentElement;
    const left = Math.min(rect.left, viewport.clientWidth - tip.offsetWidth - 8);
    const top =
      rect.bottom + tip.offsetHeight + 14 > viewport.clientHeight
        ? rect.top - tip.offsetHeight - 6
        : rect.bottom + 6;
    tip.style.left = Math.max(8, left) + "px";
    tip.style.top = Math.max(8, top) + "px";
  }
  function show() {
    if (!person()) return;
    tip.showPopover();
    position();
    window.addEventListener("resize", position);
  }
  function hide() {
    window.removeEventListener("resize", position);
    if (tip?.matches(":popover-open")) tip.hidePopover();
  }
  onCleanup(hide);
  return (
    <span
      class={styles.profile}
      tabindex={person() ? 0 : undefined}
      aria-describedby={person()?.email ? tipId : undefined}
      onPointerEnter={show}
      onPointerLeave={hide}
      onFocus={show}
      onBlur={hide}
      onClick={(e) => {
        if (person()) {
          e.stopPropagation();
          show();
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
          id={tipId}
          class={styles.tip}
        >
          <strong aria-hidden="true">{person()?.nickname}</strong>
          {person()?.email && <span>{person()?.email}</span>}
        </span>
      )}
    </span>
  );
}
