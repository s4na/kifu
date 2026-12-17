import { Action } from "../../design/ui";
import { browserURL } from "../../app/route";
import { guardChanges } from "../../app/navigation";
import { createSignal } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { SprintSettings } from "../../generated/bindings";
import { sprintAt, today } from "./calendar";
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
            <table aria-label="スプリント設定">
              <tbody>
                <tr>
                  <th scope="row">
                    <label for="sprint-start">開始曜日</label>
                  </th>
                  <td>
                    <select
                      id="sprint-start"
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
                  </td>
                </tr>
                <tr>
                  <th scope="row">
                    <label for="sprint-length">スプリントの長さ</label>
                  </th>
                  <td>
                    <select
                      id="sprint-length"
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
                  </td>
                </tr>
              </tbody>
            </table>
            <p>1月1日を含む期間がスプリント1です。保存済みの作業予定日は変わりません。</p>
            <table aria-label="スプリントの予定" aria-live="polite">
              <thead>
                <tr>
                  <th scope="col">時期</th>
                  <th scope="col">スプリント</th>
                  <th scope="col">開始日</th>
                  <th scope="col">終了日</th>
                </tr>
              </thead>
              <tbody>
                {["現在", "次回", "次々回"].map((name, n) => {
                  const sprint = sprintAt(today(), settings()!, n);
                  return (
                    <tr>
                      <th scope="row">{name}</th>
                      <td>
                        {sprint.year}年 S{sprint.number}
                      </td>
                      <td>
                        <time datetime={sprint.start}>
                          {sprint.start.slice(5).replace("-", "/")}
                        </time>
                      </td>
                      <td>
                        <time datetime={sprint.end}>{sprint.end.slice(5).replace("-", "/")}</time>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        <p role="alert">{error()}</p>
        {!props.readOnly && original() && (
          <div class={styles.actions}>
            <span role="status">{notice()}</span>
            <Action disabled={!dirty() || busy()} onClick={() => reset(original()!)}>
              変更を戻す
            </Action>
            <Action variant="primary" disabled={!dirty() || busy()} onClick={save}>
              保存
            </Action>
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
