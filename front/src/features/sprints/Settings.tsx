import { browserURL } from "../../app/route";
import { guardChanges } from "../../app/navigation";
import { createSignal } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import ui from "../../design/components.module.css";
import type { SprintSettings } from "../../generated/bindings";
import { label, sprintAt, today } from "./calendar";
import styles from "./Sprint.module.css";

export const loadSettings = () => api.GET("/api/sprints").then(unwrap);

export function Settings(props: { readOnly: boolean; directory: boolean }) {
  const [original, setOriginal] = createSignal<SprintSettings>();
  const [notice, setNotice] = createSignal("");
  const [settings, setSettings] = createSignal<SprintSettings>();
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const dirty = () =>
    settings()?.weeks !== original()?.weeks || settings()?.start_day !== original()?.start_day;
  guardChanges(dirty);
  function reset(value: SprintSettings) {
    setOriginal(value);
    setSettings(value);
    setError("");
    setNotice("");
  }
  void loadSettings()
    .then(reset)
    .catch((e) => setError(message(e)));
  async function save() {
    const body = settings();
    if (!body || busy()) return;
    setBusy(true);
    try {
      reset(unwrap(await api.POST("/api/sprints", { body })));
      setNotice("保存しました。");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main class={styles.settings}>
      <h2>設定</h2>
      <section>
        <h3>スプリント</h3>
        {settings() && (
          <>
            <div class={styles.pair}>
              <label>
                開始曜日
                <select
                  disabled={props.readOnly || busy()}
                  value={settings()!.start_day}
                  onChange={(e) => {
                    setNotice("");
                    setSettings({ ...settings()!, start_day: Number(e.currentTarget.value) });
                  }}
                >
                  {Array.from("日月火水木金土").map((name, index) => (
                    <option value={index}>{name}曜日</option>
                  ))}
                </select>
              </label>
              <label>
                スプリントの長さ
                <select
                  disabled={props.readOnly || busy()}
                  value={settings()!.weeks}
                  onChange={(e) => {
                    setNotice("");
                    setSettings({ ...settings()!, weeks: Number(e.currentTarget.value) });
                  }}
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
        {!props.readOnly && original() && (
          <div class={styles.actions}>
            <span role="status">{notice()}</span>
            <button disabled={!dirty() || busy()} onClick={() => reset(original()!)}>
              変更を戻す
            </button>
            <button class={ui.primary} disabled={!dirty() || busy()} onClick={save}>
              保存
            </button>
          </div>
        )}
      </section>
      <section>
        <h3>管理</h3>
        <a href={browserURL("/calendars")}>
          営業日カレンダー<span>定休日・祝日・臨時営業日</span>
        </a>
        {props.directory && (
          <a href={browserURL("/members")}>
            メンバーとグループ<span>ニックネーム・チーム・臨時グループ</span>
          </a>
        )}
      </section>
    </main>
  );
}
