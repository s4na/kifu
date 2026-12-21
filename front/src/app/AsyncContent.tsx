import { Errored, Loading } from "solid-js";
import type { JSX } from "@solidjs/web";
import styles from "../design/components.module.css";
import { Action } from "../design/ui";

export function AsyncContent(props: { children: JSX.Element; close?: () => void }) {
  const close = () =>
    props.close && (
      <Action class={styles.dialogClose} label="閉じる" icon="close" onClick={props.close} />
    );
  return (
    <Errored
      fallback={<p role="alert">表示できませんでした。ページを再読み込みしてください。{close()}</p>}
    >
      <Loading fallback={<p role="status">読み込み中…{close()}</p>}>{props.children}</Loading>
    </Errored>
  );
}
