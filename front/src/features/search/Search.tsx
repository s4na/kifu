import { browserURL, currentURL } from "../../app/route";
import { Action } from "../../design/ui";
import { dismissBackdrop } from "../../design/dialog";
import type { JSX } from "@solidjs/web";
import { createSignal, For, onCleanup } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import { kinds } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import type { SearchResults } from "../../generated/bindings";
import styles from "./Search.module.css";

type Hit = NonNullable<SearchResults["hits"]>[number];
export function Search(props: {
  workspace: Workspace;
  close: () => void;
  floating: () => JSX.Element;
  bind: (open: () => void) => void;
}) {
  let dialog!: HTMLDialogElement, input!: HTMLInputElement;
  let timer: number | undefined,
    composing = false;
  let controller: AbortController | undefined;
  const [rows, setRows] = createSignal<Hit[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [next, setNext] = createSignal<number>();
  const [term, setTerm] = createSignal("");
  function cancel() {
    clearTimeout(timer);
    controller?.abort();
    setBusy(false);
  }
  function open() {
    props.workspace.setNav(false);
    dialog.showModal();
    input.value = new URLSearchParams(currentURL().search).get("q") ?? "";
    input.focus();
    input.select();
    schedule();
  }
  props.bind(open);
  onCleanup(cancel);
  function schedule() {
    cancel();
    setNext(undefined);
    setRows([]);
    setError("");
    const q = input.value.trim();
    setTerm(q);
    if (!composing && currentURL().pathname === "/search") {
      const url = currentURL();
      if (q) url.searchParams.set("q", q);
      else url.searchParams.delete("q");
      history.replaceState(history.state, "", browserURL(url));
    }

    if (!q || composing) return;
    setBusy(true);
    timer = window.setTimeout(() => load(q), 180);
  }
  async function load(query: string, offset = 0) {
    cancel();
    const request = new AbortController();
    controller = request;
    setBusy(true);
    try {
      const result = await api
        .POST("/api/search", { body: { query, offset }, signal: request.signal })
        .then(unwrap);
      if (request.signal.aborted) return;
      setRows((old) => [...old, ...(result.hits ?? [])]);
      setNext(result.next);
    } catch (e) {
      if (!request.signal.aborted) setError(message(e));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  async function choose(hit: Hit) {
    cancel();
    if (hit.review_id) {
      props.workspace.openReviews(hit.item_id, false, hit.review_id);
      return;
    }
    const request = new AbortController();
    controller = request;
    try {
      await props.workspace.editById(hit.item_id, hit.comment_id, request.signal);
    } catch (e) {
      if (!request.signal.aborted) setError(message(e));
    }
  }
  return (
    <dialog
      ref={(el) => {
        dialog = el;
      }}
      class={styles.dialog}
      aria-label="全文検索"
      onClose={props.close}
      onClick={dismissBackdrop}
    >
      <header>
        <input
          ref={(el) => {
            input = el;
          }}
          type="search"
          aria-label="全文検索"
          placeholder="タイトル、本文、Todo、タグ、コメント、確認事項を検索"
          onCompositionStart={() => {
            composing = true;
            cancel();
          }}
          onCompositionEnd={() => {
            composing = false;
            schedule();
          }}
          onInput={schedule}
        />
        <Action label="閉じる" icon="close" onClick={() => dialog.close()} />
      </header>
      <section>
        <p role="alert">{error()}</p>
        <For each={rows()}>
          {(hit) => (
            <Action class={styles.hit} onClick={() => choose(hit)}>
              <span>{hit.title}</span>
              <small>
                {kinds[hit.kind as keyof typeof kinds]} {hit.item_id}
                {hit.comment_id ? " · コメント" : hit.review_id ? " · 確認事項" : ""}
                {hit.archived ? " · アーカイブ" : ""}
              </small>
              {hit.snippet && hit.snippet !== hit.title && <span>{hit.snippet}</span>}
            </Action>
          )}
        </For>
        {busy() ? (
          <p role="status">検索中…</p>
        ) : (
          !rows().length &&
          !error() && (
            <p>
              {term()
                ? "一致する項目がありません。"
                : "空白で区切ると、すべての語を含む項目を検索できます。"}
            </p>
          )
        )}
        {next() && (
          <Action disabled={busy()} onClick={() => load(term(), next())}>
            さらに読み込む
          </Action>
        )}
      </section>
      {props.floating()}
    </dialog>
  );
}
