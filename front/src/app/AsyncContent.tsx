import { Errored, Loading } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Action } from "../design/ui";

export function AsyncContent(props: { children: JSX.Element; close?: () => void }) {
  const close = () => props.close && <Action onClick={props.close}>閉じる</Action>;
  return (
    <Errored
      fallback={<p role="alert">表示できませんでした。ページを再読み込みしてください。{close()}</p>}
    >
      <Loading fallback={<p role="status">読み込み中…{close()}</p>}>{props.children}</Loading>
    </Errored>
  );
}
