import { highlight, motionEnabled } from "../../design/motion";
import type { Status } from "../../generated/bindings";

export function showStatus(id: number, status: Status) {
  if (!motionEnabled()) return;
  requestAnimationFrame(() => {
    const control = document.querySelector(
      `[role="tabpanel"][data-selected] [data-issue-status="${id}-${status}"]`,
    );
    highlight(control, status === "done");
    control
      ?.querySelector("svg")
      ?.animate(
        { transform: ["scale(.8)", "scale(1.35)", "scale(1)"] },
        { duration: 260, easing: "ease-out" },
      );
  });
}

export function completeTodo(row: HTMLElement, count: HTMLElement, allDone: boolean) {
  if (!row.isConnected || !motionEnabled()) return;
  row
    .querySelector('[role="checkbox"]')
    ?.animate(
      { transform: ["scale(.8)", "scale(1.35) rotate(-9deg)", "scale(.95)", "scale(1)"] },
      { duration: 300, easing: "ease-out" },
    );
  count.animate({ transform: ["scale(1)", "scale(1.2)", "scale(1)"] }, 260);
  if (!allDone) return;

  const colors = [
    "var(--confetti-green)",
    "var(--confetti-orange)",
    "var(--confetti-purple)",
    "var(--confetti-red)",
  ];
  for (let i = 0; i < 16; i++) {
    const piece = document.createElement("i");
    piece.setAttribute("aria-hidden", "true");
    piece.style.cssText =
      "position:absolute;left:50%;top:50%;width:4px;height:7px;border-radius:1px;pointer-events:none";
    piece.style.background = colors[i % colors.length];
    count.append(piece);
    const angle = (i * Math.PI) / 8;
    const distance = 26 + (i % 3) * 9;
    const x = Math.cos(angle) * distance - 15;
    const y = Math.sin(angle) * distance;
    const burst = piece.animate(
      [
        { transform: "translate(0,0) rotate(0deg) scale(0.15)" },
        {
          transform: `translate(${x}px,${y - 12}px) rotate(150deg) scale(1)`,
          opacity: 1,
          offset: 0.55,
        },
        { transform: `translate(${x * 1.2}px,${y + 8}px) rotate(270deg) scale(1)`, opacity: 0 },
      ],
      { duration: 560, easing: "ease-out" },
    );
    burst.onfinish = burst.oncancel = () => piece.remove();
  }
}

export function landCard(board: HTMLElement, id: number, status: string) {
  if (!motionEnabled()) return;
  requestAnimationFrame(() => {
    board.querySelector(`[data-column="${status}"] article[data-id="${id}"]`)?.animate(
      {
        transform: ["translateY(-9px) scale(.98)", "translateY(3px)", "translateY(-1px)", "none"],
      },
      { duration: 320, easing: "ease-out" },
    );
  });
}
