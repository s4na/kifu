import { iconText } from "../../design/icons";
import { Action } from "../../design/ui";
import { createSignal, onCleanup } from "solid-js";
import { api, lookup, unwrap } from "../../api/client";
import type { ItemOption } from "../../generated/bindings";
import { itemLabel } from "../../app/items";
import styles from "./ItemPicker.module.css";

export function ItemPicker(props: {
  field: string;
  name?: string;
  label: string;
  placeholder: string;
  scope: "all" | "review" | "issue_parent" | "project_parent" | "issue" | "project" | "initiative";
  exclude?: number;
  initial?: ItemOption;
  initialId?: number;
  required?: boolean;
  action?: boolean;
  compact?: boolean;
  changed: (row?: ItemOption) => void;
}) {
  const prefix = props.field;
  // Preserve the parent even if it is outside the loaded page or the lookup fails.
  const initial =
    props.initial ?? (props.initialId ? { id: props.initialId, title: "親", kind: "" } : undefined);
  const [selected, setSelected] = createSignal<ItemOption | undefined>(initial);
  const [options, setOptions] = createSignal<ItemOption[]>([]);
  const [active, setActive] = createSignal(-1);
  const [notice, setNotice] = createSignal("");
  let input: HTMLInputElement;
  let controller: AbortController | undefined;
  let timer: number | undefined;
  let composing = false;
  const display = (row?: ItemOption) =>
    row?.kind === "issue" ? row.title + "（ID " + row.id + "）" : (row?.title ?? "");
  if (!props.initial && initial) {
    lookup([initial.id])
      .then(([row]) => {
        if (row && selected() === initial) {
          setSelected(row);
          if (input.value === display(initial)) input.value = display(row);
        }
      })
      .catch(() => setNotice("親のタイトルを取得できませんでした。"));
  }
  function stop() {
    window.clearTimeout(timer);
    controller?.abort();
  }
  onCleanup(stop);
  function dismiss() {
    stop();
    setOptions([]);
    setActive(-1);
    setNotice("");
  }
  function restore() {
    dismiss();
    input.value = display(selected());
  }
  function choose(row?: ItemOption) {
    const previous = selected();
    if (!props.action) setSelected(row);
    dismiss();
    input.value = props.action ? "" : display(row);
    if (row?.id !== previous?.id) props.changed(row);
  }
  function search() {
    dismiss();
    const query = input.value.trim();
    if (!query || composing) return;
    const request = new AbortController();
    controller = request;
    setNotice("検索中…");
    timer = window.setTimeout(async () => {
      try {
        const rows = await api
          .POST("/api/item-options", {
            body: { scope: props.scope, id: props.exclude, query },
            signal: request.signal,
          })
          .then(unwrap);
        if (request.signal.aborted) return;
        setOptions(rows);
        setActive(rows.length ? 0 : -1);
        setNotice(rows.length ? "" : "候補がありません");
      } catch {
        if (!request.signal.aborted) setNotice("検索できませんでした。もう一度入力してください。");
      }
    }, 150);
  }
  function keydown(e: KeyboardEvent) {
    if (composing || e.isComposing || e.keyCode === 229) return;
    if (
      e.key === "Escape" &&
      (options().length || notice() || input.value !== display(selected()))
    ) {
      e.preventDefault();
      e.stopPropagation();
      restore();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const row = options()[active()];
      if (row) choose(row);
      return;
    }
    const length = options().length;
    if (!length || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const n = (active() + (e.key === "ArrowDown" ? 1 : -1) + length) % length;
    setActive(n);
    document.getElementById(prefix + "-option-" + n)?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div class={styles.picker}>
      {!props.compact && <label for={prefix + "-search"}>{props.label}</label>}
      <div class={styles.controls}>
        {!props.action && (
          <input type="hidden" name={props.name ?? prefix} value={selected()?.id ?? 0} />
        )}
        <input
          id={prefix + "-search"}
          aria-label={props.label}
          required={props.required}
          ref={(el) => {
            input = el;
            el.value = display(selected());
          }}
          type="text"
          role="combobox"
          autocomplete="off"
          aria-autocomplete="list"
          aria-expanded={options().length ? "true" : "false"}
          aria-controls={prefix + "-options"}
          aria-activedescendant={active() >= 0 ? prefix + "-option-" + active() : undefined}
          placeholder={props.placeholder}
          onFocus={(e) => e.currentTarget.select()}
          onCompositionStart={() => {
            composing = true;
            dismiss();
          }}
          onCompositionEnd={() => {
            composing = false;
            if (document.activeElement === input) search();
          }}
          onInput={(e) => {
            if (!e.isComposing) search();
          }}
          onBlur={() => {
            composing = false;
            restore();
          }}
          onKeyDown={keydown}
        />
        {selected() && (
          <Action
            type="button"
            aria-label={props.label + "を解除"}
            onClick={() => {
              choose();
              input.focus();
            }}
          >
            ×
          </Action>
        )}
      </div>
      <div class={styles.menu} hidden={!options().length && !notice()}>
        <div role="status">{notice()}</div>
        <div id={prefix + "-options"} role="listbox" aria-label={props.label + "の候補"}>
          {options().map((row, n) => (
            <div
              id={prefix + "-option-" + n}
              role="option"
              aria-selected={active() === n ? "true" : "false"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(row)}
            >
              <span>{itemLabel(row.kind, row.id)}</span>
              <span>
                {iconText(row.title)}
                {row.archived_at && "（アーカイブ）"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
