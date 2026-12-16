import { createSignal, onCleanup } from "solid-js";
import { api, unwrap } from "../../api/client";
import type { ParentOption, Kind } from "../../generated/bindings";
import { kinds } from "../../app/items";
import styles from "./ParentPicker.module.css";

export function ParentPicker(props: {
  kind: Kind;
  id?: number;
  initial?: ParentOption;
  changed: () => void;
}) {
  const [selected, setSelected] = createSignal(props.initial);
  const [options, setOptions] = createSignal<ParentOption[]>([]);
  const [active, setActive] = createSignal(-1);
  const [notice, setNotice] = createSignal("");
  let input: HTMLInputElement;
  let controller: AbortController | undefined;
  let timer: number | undefined;
  let composing = false;
  const display = () => (selected() ? "#" + selected()!.id + " " + selected()!.title : "");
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
    input.value = display();
  }
  function choose(parent?: ParentOption) {
    if (parent?.id !== selected()?.id) props.changed();
    setSelected(parent);
    dismiss();
    input.value = parent ? "#" + parent.id + " " + parent.title : "";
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
          .POST("/api/parents", {
            body: { kind: props.kind, id: props.id, query },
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
    if (e.key === "Escape" && (options().length || notice() || input.value !== display())) {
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
    document.getElementById("parent-option-" + n)?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div class={styles.picker}>
      <label for="parent-search">親</label>
      <div class={styles.controls}>
        <input type="hidden" name="parent_id" value={selected()?.id ?? 0} />
        <input
          id="parent-search"
          ref={(el) => {
            input = el;
            el.value = display();
          }}
          type="text"
          role="combobox"
          autocomplete="off"
          aria-autocomplete="list"
          aria-expanded={options().length ? "true" : "false"}
          aria-controls="parent-options"
          aria-activedescendant={active() >= 0 ? "parent-option-" + active() : undefined}
          placeholder={
            props.kind === "project"
              ? "イニシアチブ名・ID で検索"
              : "プロジェクト名・イシュー名・ID で検索"
          }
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
          <button
            type="button"
            aria-label="親を解除"
            onClick={() => {
              choose();
              input.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      <div class={styles.menu} hidden={!options().length && !notice()}>
        <div role="status">{notice()}</div>
        <div id="parent-options" role="listbox" aria-label="親の候補">
          {options().map((row, n) => (
            <div
              id={"parent-option-" + n}
              role="option"
              aria-selected={active() === n ? "true" : "false"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(row)}
            >
              <span>
                {kinds[row.kind as Kind]} #{row.id}
              </span>
              {row.title}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
