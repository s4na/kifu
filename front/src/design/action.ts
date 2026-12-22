import styles from "./components.module.css";

export function actionClass(variant?: "primary") {
  return variant === "primary" ? styles.primary : styles.quiet;
}
