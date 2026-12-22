import { iconPalette, IconPicker } from "../../design/iconPalette";
import { Action } from "../../design/ui";
import type { Revision } from "../collaboration/session";
import { createSignal, onCleanup } from "solid-js";
import { Textarea } from "@ui-sdk/solid/textarea";
import { Voice } from "../voice/Voice";
import voice from "../voice/Voice.module.css";
import styles from "./Body.module.css";
import { formats, type Attachments } from "./attachments";
import { renderPreview } from "./preview";

export function Body(props: {
  titles: ReadonlyMap<number, string>;
  initial: string;
  revision?: Revision;
  bindStop: (stop: () => void) => void;
  attachments: Attachments;
}) {
  let field!: HTMLTextAreaElement;
  let picker!: HTMLInputElement;
  const [preview, setPreview] = createSignal(false);
  const [error, setError] = createSignal("");
  const [sharing, setSharing] = createSignal(false);
  const [notice, setNotice] = createSignal("");
  let disconnect: (() => void) | undefined;
  let generation = 0;
  function stop() {
    generation++;
    disconnect?.();
    disconnect = undefined;
    setSharing(false);
    setNotice("");
  }
  onCleanup(stop);
  props.bindStop(stop);
  async function toggle() {
    if (sharing()) {
      stop();
      return;
    }
    const revision = props.revision;
    if (!revision) return;
    const initial = props.initial.replace(/\r\n?/g, "\n");
    if (field.value !== initial || initial.includes("attachment:") || initial.length > 100000) {
      setNotice("保存済みの本文から参加してください。共同編集は10万文字までです。");
      return;
    }
    const id = ++generation;
    setSharing(true);
    setNotice("接続中…");
    try {
      const { connect } = await import("../collaboration/session");
      if (id !== generation) return;
      if (field.value !== initial) throw Error();
      disconnect = connect(revision, field, setNotice, (reason) => {
        disconnect = undefined;
        setSharing(false);
        setNotice(reason);
      });
    } catch {
      if (id === generation) {
        setNotice("共同編集を開始できません。通常の編集を続けられます。");
        setSharing(false);
      }
    }
  }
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
        {props.revision && (
          <Action
            data-sharing={sharing() ? "" : undefined}
            type="button"
            aria-pressed={sharing() ? "true" : "false"}
            onClick={toggle}
          >
            {sharing() ? "共同編集を終了" : "共同編集に参加"}
          </Action>
        )}
        {!preview() && (
          <>
            <Action type="button" onClick={() => picker.click()}>
              画像を追加
            </Action>
            <Action
              type="button"
              onClick={() => insert("\n```mermaid\nflowchart LR\n  A[開始] --> B[完了]\n```\n")}
            >
              Mermaid
            </Action>
          </>
        )}
        <Action type="button" onClick={() => setPreview(!preview())}>
          {preview() ? "編集" : "プレビュー"}
        </Action>
      </div>
      {notice() && (
        <div class={styles.sharing}>
          <span>{notice()}</span>
          {sharing() && (
            <small>本文とカーソル位置を参加者に共有します。保存は代表者が行ってください。</small>
          )}
        </div>
      )}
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
              iconPalette(el);
            }}
            id="body"
            name="body"
            rows={4}
            defaultValue={props.initial}
            placeholder="Markdown で入力、または画像を貼り付け"
          />
          <IconPicker label="本文" />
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
