import { createSignal, createMemo } from "solid-js";
import { message } from "../../api/client";
import type { SprintSettings } from "../../generated/bindings";
import { choices, label, sprintAt, today } from "./calendar";
import { loadSettings } from "./Settings";
import styles from "./Sprint.module.css";

export function Period(props: { start?: string; end?: string; changed: () => void }) {
  const [settings, setSettings] = createSignal<SprintSettings>();
  const [error, setError] = createSignal("");
  const [start, setStart] = createSignal(props.start || "");
  const [end, setEnd] = createSignal(props.end || "");
  const now = today();
  loadSettings()
    .then((v) => setSettings(v))
    .catch((e) => setError(message(e)));
  function update(a: string, b: string) {
    setStart(a);
    setEnd(b);
    props.changed();
  }
  function quick(offset: number) {
    const s = sprintAt(now, settings()!, offset);
    update(s.start, s.end);
  }
  function picker(side: "start" | "end") {
    const first = side === "start";
    const value = first ? start : end;
    const list = createMemo(() =>
      settings() ? choices(value() || start() || now, settings()!) : [],
    );
    function change(date: string) {
      const s = sprintAt(date, settings()!);
      if (first)
        update(
          date,
          !end() || end() < date || !start() || sprintAt(start(), settings()!).end === end()
            ? s.end
            : end(),
        );
      else update(!start() || start() > date ? s.start : start(), date);
    }
    return (
      <label>
        {first ? "開始スプリント" : "終了スプリント"}
        <select
          disabled={!settings()}
          value={value()}
          onChange={(e) => change(e.currentTarget.value)}
        >
          <option value="" disabled>
            未設定
          </option>
          {value() && !list().some((s) => s[side] === value()) && (
            <option value={value()}>{value()}（保存済み）</option>
          )}
          {list().map((s) => (
            <option value={s[side]} selected={s[side] === value()}>
              {label(s)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <fieldset class={styles.period}>
      <legend>作業予定期間</legend>
      <div class={styles.quick}>
        <button type="button" disabled={!settings()} onClick={() => quick(0)}>
          今のスプリント
        </button>
        <button type="button" disabled={!settings()} onClick={() => quick(1)}>
          次のスプリント
        </button>
        {start() && (
          <button type="button" onClick={() => update("", "")}>
            解除
          </button>
        )}
      </div>
      <div class={styles.pair}>
        {picker("start")}
        {picker("end")}
      </div>
      {start() && (
        <output>
          {start()} 〜 {end()}
        </output>
      )}
      <input type="hidden" name="planned_start" value={start()} />
      <input type="hidden" name="planned_end" value={end()} />
      <p role="alert">{error()}</p>
    </fieldset>
  );
}
