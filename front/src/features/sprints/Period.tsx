import { createSignal, createMemo, onCleanup } from "solid-js";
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
  const [expanded, setExpanded] = createSignal(false);
  const refresh = () =>
    loadSettings()
      .then((v) => setSettings(v))
      .catch((e) => setError(message(e)));
  refresh();
  window.addEventListener("kifu:sprints", refresh);
  onCleanup(() => window.removeEventListener("kifu:sprints", refresh));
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
    const date = first ? start : end;
    const value = () => {
      const day = date(),
        config = settings();
      return day.length === 10 && config && sprintAt(day, config)[side] === day ? day : "";
    };
    const list = createMemo(() =>
      settings()
        ? choices(
            date().length === 10 ? date() : start().length === 10 ? start() : now,
            settings()!,
          )
        : [],
    );
    function change(date: string) {
      if (!date) return;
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
            選択してください
          </option>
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
      <div class={styles.pair}>
        <label>
          開始日
          <input
            type="date"
            name="planned_start"
            max="9999-12-31"
            value={start()}
            required={!!end()}
            onInput={(e) => setStart(e.currentTarget.value)}
          />
        </label>
        <label>
          終了日
          <input
            type="date"
            name="planned_end"
            max="9999-12-31"
            value={end()}
            required={!!start()}
            min={start()}
            onInput={(e) => setEnd(e.currentTarget.value)}
          />
        </label>
      </div>
      <div class={styles.quick}>
        <button type="button" disabled={!settings()} onClick={() => quick(0)}>
          今のスプリント
        </button>
        <button type="button" disabled={!settings()} onClick={() => quick(1)}>
          次のスプリント
        </button>
        <button
          type="button"
          aria-expanded={expanded() ? "true" : "false"}
          onClick={() => setExpanded(!expanded())}
        >
          スプリントを指定 {expanded() ? "⌃" : "⌄"}
        </button>
        {(start() || end()) && (
          <button type="button" onClick={() => update("", "")}>
            解除
          </button>
        )}
      </div>
      {expanded() && (
        <div class={styles.pair}>
          {picker("start")}
          {picker("end")}
        </div>
      )}
      <p role="alert">{error()}</p>
    </fieldset>
  );
}
