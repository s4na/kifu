import { Action } from "../../design/ui";
import { createEffect, createMemo, createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Calendar } from "../../generated/bindings";
import { bounds, exceptionOn, localDate, monthDays, setRange, type Exception } from "./month";
import { weekdays } from "./rule";
import styles from "./Calendar.module.css";

export function MonthCard(props: {
  calendar: Calendar;
  month: string;
  go: (month: string) => void;
  editing: boolean;
  patch: (changes: Partial<Calendar>) => void;
}) {
  const today = localDate(new Date());
  const year = () => Number(props.month.slice(0, 4));
  const [names, setNames] = createSignal<Map<string, string>>();
  const [error, setError] = createSignal("");
  const days = createMemo(() => monthDays(props.month));
  createEffect(
    () => (props.calendar.japan ? year() : 0),
    (y) => {
      setNames(undefined);
      setError("");
      if (!y) return;
      const ctrl = new AbortController();
      void api
        .POST("/api/calendar/holidays", { body: { year: y }, signal: ctrl.signal })
        .then(unwrap)
        .then((rows) => {
          if (!ctrl.signal.aborted) setNames(new Map((rows ?? []).map((h) => [h.date, h.name])));
        })
        .catch((e) => {
          if (!ctrl.signal.aborted) setError(message(e));
        });
      return () => ctrl.abort();
    },
  );
  function shift(delta: number) {
    const d = new Date(props.month + "-01");
    d.setUTCMonth(d.getUTCMonth() + delta);
    props.go(d.toISOString().slice(0, 7));
  }
  function closed(date: string) {
    return (
      props.calendar.closed.includes(String(new Date(date).getUTCDay())) || !!names()?.has(date)
    );
  }
  function tile(date: string) {
    const exception = createMemo(() => exceptionOn(props.calendar, date));
    const off = createMemo(() => (exception() ? exception() === "holidays" : closed(date)));
    const label = () => (exception() ? (off() ? "臨休" : "出勤") : names()?.get(date));
    const desc = () =>
      [date, off() ? "休業日" : "営業日", names()?.get(date), exception() ? "個別設定" : ""]
        .filter(Boolean)
        .join(" ");
    return (
      <Action
        type="button"
        class={styles.day}
        data-off={off() ? "" : undefined}
        data-custom={exception()}
        data-today={date === today ? "" : undefined}
        disabled={!props.editing || (props.calendar.japan && !names())}
        aria-label={desc()}
        title={desc()}
        onClick={() =>
          props.patch(
            setRange(
              props.calendar,
              date,
              date,
              exception() ? undefined : off() ? "open" : "holidays",
            ),
          )
        }
      >
        <span>{Number(date.slice(-2))}</span>
        <small>{label()}</small>
      </Action>
    );
  }
  return (
    <section class={styles.month}>
      <div class={styles.monthNav}>
        <Action
          type="button"
          aria-label="前の月"
          disabled={props.month === "0100-01"}
          onClick={() => shift(-1)}
        >
          ‹
        </Action>
        <input
          type="month"
          aria-label="表示する月"
          min="0100-01"
          max="9999-12"
          value={props.month}
          onChange={(e) => {
            const el = e.currentTarget;
            if (/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(el.value) && el.validity.valid)
              props.go(el.value);
            else el.value = props.month;
          }}
        />
        <Action
          type="button"
          aria-label="次の月"
          disabled={props.month === "9999-12"}
          onClick={() => shift(1)}
        >
          ›
        </Action>
        <Action type="button" onClick={() => props.go(today.slice(0, 7))}>
          今月
        </Action>
      </div>
      {error() && <p role="alert">{error()}</p>}
      {props.calendar.japan && !names() && !error() && <small>祝日を確認中…</small>}
      <div class={styles.grid}>
        {[...weekdays].map((day) => (
          <span>{day}</span>
        ))}
        {Array.from({ length: days().offset }, () => (
          <span />
        ))}
        <For each={days().dates}>{tile}</For>
      </div>
      <div class={styles.legend}>
        <span>営業日</span>
        <span>休業日</span>
        <span>臨時営業日</span>
      </div>
      {props.editing && (
        <>
          <p>日付を押すと営業・休業が切り替わります。もう一度押すと通常の設定に戻ります。</p>
          <RangeEditor calendar={props.calendar} patch={props.patch} go={props.go} />
        </>
      )}
    </section>
  );
}

function RangeEditor(props: {
  calendar: Calendar;
  patch: (changes: Partial<Calendar>) => void;
  go: (month: string) => void;
}) {
  const [start, setStart] = createSignal("");
  const [end, setEnd] = createSignal("");
  const [kind, setKind] = createSignal<Exception | "">("holidays");
  return (
    <details class={styles.ranges}>
      <summary>期間をまとめて設定・例外日の確認</summary>
      <div class={styles.rangeForm} data-reveal="">
        <label>
          開始日
          <input
            type="date"
            min="0100-01-01"
            max="9999-12-31"
            value={start()}
            onInput={(e) => setStart(e.currentTarget.value)}
          />
        </label>
        <label>
          終了日
          <input
            type="date"
            min="0100-01-01"
            max="9999-12-31"
            value={end()}
            onInput={(e) => setEnd(e.currentTarget.value)}
          />
        </label>
        <select
          aria-label="期間の設定"
          onChange={(e) => setKind(e.currentTarget.value as Exception | "")}
        >
          <option value="holidays">休業日</option>
          <option value="open">臨時営業日</option>
          <option value="">通常に戻す</option>
        </select>
        <Action
          type="button"
          disabled={
            start().length !== 10 ||
            end().length !== 10 ||
            start() < "0100-01-01" ||
            start() > end()
          }
          onClick={() => {
            props.patch(setRange(props.calendar, start(), end(), kind() || undefined));
            props.go(start().slice(0, 7));
            setStart("");
            setEnd("");
          }}
        >
          適用
        </Action>
      </div>
      {(["holidays", "open"] as const).map((key) => (
        <For each={props.calendar[key] ?? []}>
          {(span) => {
            const { start, end } = bounds(span);
            return (
              <div class={styles.span}>
                <Action type="button" onClick={() => props.go(start.slice(0, 7))}>
                  {key === "open" ? "営業" : "休業"}　{span.replace("..", " 〜 ")}
                </Action>
                <Action
                  type="button"
                  aria-label={span + " の設定を解除"}
                  onClick={() => props.patch(setRange(props.calendar, start, end))}
                >
                  解除
                </Action>
              </div>
            );
          }}
        </For>
      ))}
    </details>
  );
}
