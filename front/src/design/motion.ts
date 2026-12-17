export function motionEnabled() {
  return matchMedia("(prefers-reduced-motion: no-preference)").matches;
}

// Draw attention to the result without moving it or taking keyboard focus.
export function highlight(target: Element | null, complete = false) {
  if (!target?.isConnected || !motionEnabled()) return;
  const color = complete ? "var(--success)" : "var(--focus)";
  target.animate([{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)` }, {}], {
    duration: 700,
    easing: "ease-out",
  });
}
