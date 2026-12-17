import { Action } from "../../design/ui";
import { createEffect } from "solid-js";
import type { Paging } from "../../app/listing";
import styles from "./IssuePanel.module.css";

export function LoadMore(props: { paging: Paging; column: string }) {
  const { paging, column } = props;
  let button: HTMLButtonElement;
  const busy = () => paging.busy(column);
  const failed = () => paging.failed(column);
  createEffect(
    () => !busy() && !failed() && paging.next(column),
    (next) => {
      if (!next || !("IntersectionObserver" in window)) return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) void paging.more(column);
        },
        { rootMargin: "180px 0px" },
      );
      observer.observe(button);
      return () => observer.disconnect();
    },
  );
  return (
    <Action
      ref={(el) => {
        button = el;
      }}
      type="button"
      class={styles.more}
      hidden={!paging.next(column)}
      disabled={busy()}
      onClick={() => paging.more(column)}
    >
      {failed() ? "読み込みに失敗しました。再試行" : busy() ? "読み込み中…" : "さらに読み込む"}
    </Action>
  );
}
