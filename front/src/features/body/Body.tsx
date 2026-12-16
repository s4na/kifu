import { createSignal } from "solid-js";
import { Textarea } from "@ui-sdk/solid/textarea";
import { Voice } from "../voice/Voice";
import voice from "../voice/Voice.module.css";
import styles from "./Body.module.css";
import { formats, type Attachments } from "./attachments";
import { renderPreview } from "./preview";

export function Body(props: {
  titles: ReadonlyMap<number, string>;
  initial: string;
  attachments: Attachments;
}) {
  let field!: HTMLTextAreaElement;
  let picker!: HTMLInputElement;
  const [preview, setPreview] = createSignal(false);
  const [error, setError] = createSignal("");
  function insert(text: string) {
    field.focus();
    field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function attach(files: FileList) {
    try {
      insert(props.attachments.add(Array.from(files)));
      setError("");
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }
  return (
    <div>
      <div class={styles.toolbar}>
        <label for="body">本文</label>
        {!preview() && (
          <>
            <button type="button" onClick={() => picker.click()}>
              画像を追加
            </button>
            <button
              type="button"
              onClick={() => insert("\n```mermaid\nflowchart LR\n  A[開始] --> B[完了]\n```\n")}
            >
              Mermaid
            </button>
          </>
        )}
        <button type="button" onClick={() => setPreview(!preview())}>
          {preview() ? "編集" : "プレビュー"}
        </button>
      </div>
      <input
        hidden
        type="file"
        multiple
        accept={formats.join(",")}
        ref={(el) => {
          picker = el;
        }}
        onChange={(e) => {
          if (picker.files?.length) attach(picker.files);
          e.currentTarget.value = "";
        }}
      />
      <div
        hidden={preview()}
        onInput={() => {
          if (preview()) setPreview(false);
        }}
        onPaste={(e) => {
          const files = e.clipboardData?.files;
          if (files?.length) {
            e.preventDefault();
            attach(files);
          }
        }}
      >
        <div class={voice.speechField}>
          <Textarea
            ref={(el) => {
              field = el;
            }}
            id="body"
            name="body"
            rows={4}
            defaultValue={props.initial}
            placeholder="Markdown で入力、または画像を貼り付け"
          />
          <Voice label="本文" />
        </div>
      </div>
      {error() && <div role="alert">{error()}</div>}
      {preview() && (
        <div
          class={styles.preview}
          ref={(el) => renderPreview(el, field.value, props.attachments, props.titles)}
        />
      )}
    </div>
  );
}
