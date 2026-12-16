import { dismissBackdrop } from "../../design/dialog";
import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import ui from "../../design/components.module.css";
import type { SprintSettings } from "../../generated/bindings";
import { label, sprintAt, today } from "./calendar";
import styles from "./Sprint.module.css";

export const loadSettings = () => api.GET("/api/sprints").then(unwrap);

export function Settings(props: {
  readOnly?: boolean;
  close: () => void;
  floating: () => JSX.Element;
  bind: (open: () => void) => void;
}) {
  let dialog: HTMLDialogElement;
  const [settings, setSettings] = createSignal<SprintSettings>();
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  props.bind(async () => {
    setError("");
    setSettings(undefined);

    try {
      setSettings(await loadSettings());
    } catch (e) {
      setError(message(e));
    } finally {
      requestAnimationFrame(() => {
        if (dialog.isConnected) dialog.showModal();
      });
    }
  });
  async function save() {
    const body = settings();
    if (!body || busy()) return;
    setBusy(true);
    try {
      unwrap(await api.POST("/api/sprints", { body }));
      window.dispatchEvent(new Event("kifu:sprints"));
      dialog.close();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={(el) => {
        dialog = el;
      }}
      aria-label="スプリント設定"
      class={styles.settings}
      onClose={props.close}
      onClick={dismissBackdrop}
    >
      <h2>スプリント設定</h2>
      {settings() && (
        <>
          <div class={styles.pair}>
            <label>
              開始曜日
              <select
                disabled={props.readOnly}
                value={settings()!.start_day}
                onChange={(e) =>
                  setSettings({ ...settings()!, start_day: Number(e.currentTarget.value) })
                }
              >
                {Array.from("日月火水木金土").map((name, index) => (
                  <option value={index}>{name}曜日</option>
                ))}
              </select>
            </label>
            <label>
              スプリントの長さ
              <select
                disabled={props.readOnly}
                value={settings()!.weeks}
                onChange={(e) =>
                  setSettings({ ...settings()!, weeks: Number(e.currentTarget.value) })
                }
              >
                <option value="1">1週間</option>
                <option value="2">2週間</option>
              </select>
            </label>
          </div>
          <p>
            1 月 1 日を含む期間がその年のスプリント 1
            です。設定を変えても、保存済みの作業予定日は変わりません。
          </p>
          <div class={styles.preview} aria-live="polite">
            {[0, 1, 2].map((n) => (
              <div>
                <span>{["現在", "次回", "次々回"][n]}</span>
                {label(sprintAt(today(), settings()!, n))}
              </div>
            ))}
          </div>
        </>
      )}
      <p role="alert">{error()}</p>
      <div class={styles.actions}>
        <button onClick={() => dialog.close()}>{props.readOnly ? "閉じる" : "キャンセル"}</button>
        {!props.readOnly && (
          <button class={ui.primary} disabled={!settings() || busy()} onClick={save}>
            保存
          </button>
        )}
      </div>
      {props.floating()}
    </dialog>
  );
}
