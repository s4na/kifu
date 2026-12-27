import { createContext, createUniqueId, onCleanup, useContext } from "solid-js";
import type { User } from "../../generated/bindings";
import styles from "./People.module.css";

export const Profiles = createContext<() => Map<string, User>>(() => new Map());

let closeProfile: (() => void) | undefined;

export function Profile(props: { id: string }) {
  const users = useContext(Profiles);
  const person = () => users().get(props.id);
  const tipId = createUniqueId();
  let tip: HTMLSpanElement;
  let closeOnTap = false;
  function position(event?: Event) {
    if (!tip?.matches(":popover-open")) return;
    const anchor = tip.parentElement!;
    const rect = anchor.getBoundingClientRect();
    const viewport = document.documentElement;
    const scroller = event?.target;
    const clip =
      scroller instanceof Element && scroller.contains(anchor)
        ? scroller.getBoundingClientRect()
        : undefined;
    // Tabbing to a profile may scroll it into view just after focus.
    if (
      event?.type === "scroll" &&
      (!anchor.matches(":focus-visible") ||
        rect.top < Math.max(0, clip?.top ?? 0) ||
        rect.bottom > Math.min(viewport.clientHeight, clip?.bottom ?? Infinity) ||
        rect.left < Math.max(0, clip?.left ?? 0) ||
        rect.right > Math.min(viewport.clientWidth, clip?.right ?? Infinity))
    ) {
      hide();
      return;
    }
    const left = Math.min(rect.left, viewport.clientWidth - tip.offsetWidth - 8);
    const top =
      rect.bottom + tip.offsetHeight + 14 > viewport.clientHeight
        ? rect.top - tip.offsetHeight - 6
        : rect.bottom + 6;
    tip.style.left = Math.max(8, left) + "px";
    tip.style.top = Math.max(8, top) + "px";
  }
  function escape(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    hide();
  }
  function show() {
    if (!person() || closeProfile === hide) return;
    closeProfile?.();
    tip.showPopover();
    closeProfile = hide;
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.addEventListener("keydown", escape, true);
  }
  function hide() {
    if (closeProfile !== hide) return;
    closeProfile = undefined;
    window.removeEventListener("resize", position);
    window.removeEventListener("scroll", position, true);
    window.removeEventListener("keydown", escape, true);
    if (tip?.matches(":popover-open")) tip.hidePopover();
  }
  onCleanup(hide);
  return (
    <span
      class={styles.profile}
      tabindex={person() ? 0 : undefined}
      aria-describedby={person()?.email ? tipId : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") show();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") hide();
      }}
      onPointerDown={(e) => {
        closeOnTap = e.pointerType === "touch" && closeProfile === hide;
      }}
      onFocus={show}
      onBlur={hide}
      onClick={(e) => {
        if (person()) {
          e.stopPropagation();
          if (closeOnTap) hide();
          else show();
          closeOnTap = false;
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
