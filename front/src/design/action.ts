import styles from "./components.module.css";

export function actionClass(variant?: "primary") {
  return variant === "primary" ? styles.primary : styles.quiet;
}

// Go renders the same native button before Solid is loaded.
export function styleActions(root: HTMLElement) {
  for (const button of root.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
    button.className = actionClass(button.dataset.action === "primary" ? "primary" : undefined);
  }
}
