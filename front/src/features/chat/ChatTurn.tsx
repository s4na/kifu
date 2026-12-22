import type { JSX } from "@solidjs/web";
import styles from "./Chat.module.css";

export function ChatTurn(props: { question: string; latest?: boolean; children: JSX.Element }) {
  return (
    <article>
      <details open>
        <summary class={styles.question} id={props.latest ? "latest-question" : undefined}>
          <span>{props.question}</span>
        </summary>
        {props.children}
      </details>
    </article>
  );
}
