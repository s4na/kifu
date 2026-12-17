import { Action } from "../../design/ui";
import { createSignal, createEffect, For } from "solid-js";
import { api, unwrap, message } from "../../api/client";
import type { Calendar, Preview } from "../../generated/bindings";
import { options } from "../../app/items";
import { adjustments, changeRule, parseRule, toggleDay, weekdays } from "./rule";
import styles from "./Calendar.module.css";

export function Recurrence(props: {
  value: string;
  change: (raw: string) => void;
  due: string;
  id?: number;
}) {
  const unit = () => parseRule(props.value).unit;
  const fields = () => parseRule(props.value).fields;
  const field = (key: string) => fields()[key] || "";
  const change = (values: Record<string, string>) => props.change(changeRule(props.value, values));
  const [calendars, setCalendars] = createSignal<Calendar[]>([]);
  const [error, setError] = createSignal("");
  const [preview, setPreview] = createSignal<Preview>();
  const [notice, setNotice] = createSignal("");
  const monthly = () => ["day", "last", "business", "nth"].find((k) => field(k)) || "";
  const business = () => unit() === "business" || !!field("business");
  const usesCalendar = () => business() || !!field("adjust");
  createEffect(usesCalendar, (enabled) => {
    if (!enabled) return;
    setError("");
    const ctrl = new AbortController();
    void api
      .POST("/api/calendars", { body: {}, signal: ctrl.signal })
      .then(unwrap)
      .then((data) => setCalendars(data.calendars ?? []))
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(message(e));
      });
    return () => ctrl.abort();
  });
  createEffect(
    () => [props.value, props.due],
    ([recurrence, due]) => {
      setPreview(undefined);
      setNotice(due ? "計算中…" : "初回の期限を入力してください。");
      if (!due) return;
      const ctrl = new AbortController();
      const timer = setTimeout(() => {
        void api
          .POST("/api/recurrence/preview", {
            body: { id: props.id, due, recurrence },
            signal: ctrl.signal,
          })
          .then(unwrap)
          .then((result) => {
            if (!ctrl.signal.aborted) {
              setPreview(result);
              setNotice(
                result.warning ||
                  (!result.dates?.length ? "終了日までに次回の予定はありません。" : ""),
              );
            }
          })
          .catch((e) => {
            if (!ctrl.signal.aborted) setNotice(message(e));
          });
      }, 180);
      return () => {
        clearTimeout(timer);
        ctrl.abort();
      };
    },
  );
  const numbers = (n: number) =>
    Array.from({ length: n }, (_, i) => <option value={String(i + 1)}>{i + 1}</option>);
  const maxDay = (month: string) =>
    month ? new Date(Date.UTC(2000, Number(month), 0)).getUTCDate() : 31;
  const dueDay = () => String(Number(props.due.slice(8)) || 1);
  function setMonthly(key: string) {
    const opts: Record<string, string> = { day: "", last: "", business: "", nth: "" };
    if (key) opts[key] = key === "day" ? dueDay() : key === "nth" ? "1:1" : "1";
    if (key === "business") opts.adjust = "";
    else if (!field("adjust")) opts.calendar = "";
    change(opts);
  }
  return (
    <section class={styles.rule} aria-label="繰り返し条件">
      {unit() !== "weekdays" && (
        <label>
          間隔（
          {{ daily: "日", business: "営業日", weekly: "週", monthly: "か月", yearly: "年" }[unit()]}
          ）
          <input
            type="number"
            min="1"
            max="365"
            required
            value={field("interval") || "1"}
            onInput={(e) => {
              const v = e.currentTarget.value;
              if (v) change({ interval: v === "1" ? "" : v });
            }}
          />
        </label>
      )}
      {unit() === "weekly" && (
        <div class={styles.wide}>
          曜日（未選択なら期限と同じ曜日）
          <div class={styles.days}>
            {[..."1234560"].map((k) => (
              <Action
                type="button"
                aria-pressed={field("days").includes(k) ? "true" : "false"}
                onClick={() => change({ days: toggleDay(field("days"), k) })}
              >
                {weekdays[Number(k)]}
              </Action>
            ))}
          </div>
        </div>
      )}
      {unit() === "monthly" && (
        <label>
          毎月の指定
          <select value={monthly()} onChange={(e) => setMonthly(e.currentTarget.value)}>
            {options({
              "": "期限と同じ日",
              day: "日付を指定",
              last: "月末",
              nth: "第何曜日",
              business: "第何営業日・最終営業日",
            })}
          </select>
        </label>
      )}
      {unit() === "yearly" && (
        <label>
          月
          <select
            value={field("month")}
            onChange={(e) => {
              const month = e.currentTarget.value;
              change({
                month,
                day: month ? String(Math.min(maxDay(month), Number(field("day") || dueDay()))) : "",
              });
            }}
          >
            <option value="">期限と同じ月日</option>
            {numbers(12)}
          </select>
        </label>
      )}
      {field("day") && (
        <label>
          日
          <select value={field("day")} onChange={(e) => change({ day: e.currentTarget.value })}>
            {numbers(maxDay(field("month")))}
          </select>
        </label>
      )}
      {field("nth") && (
        <>
          <label>
            週の指定
            <select
              value={field("nth")[0]}
              onChange={(e) => change({ nth: e.currentTarget.value + field("nth").slice(1) })}
            >
              {options({ "1": "第1", "2": "第2", "3": "第3", "4": "第4", "5": "第5", L: "最終" })}
            </select>
          </label>
          <label>
            曜日
            <select
              value={field("nth")[2]}
              onChange={(e) => change({ nth: field("nth").slice(0, 2) + e.currentTarget.value })}
            >
              {[...weekdays].map((d, i) => (
                <option value={String(i)}>{d}曜日</option>
              ))}
            </select>
          </label>
        </>
      )}
      {field("business") && (
        <>
          <label>
            数え方
            <select
              value={Number(field("business")) < 0 ? "-" : "+"}
              onChange={(e) =>
                change({
                  business:
                    (e.currentTarget.value === "-" ? "-" : "") +
                    Math.abs(Number(field("business"))),
                })
              }
            >
              <option value="+">月初から</option>
              <option value="-">月末から</option>
            </select>
          </label>
          <label>
            何営業日目
            <select
              value={String(Math.abs(Number(field("business"))))}
              onChange={(e) =>
                change({
                  business: (Number(field("business")) < 0 ? "-" : "") + e.currentTarget.value,
                })
              }
            >
              {numbers(31)}
            </select>
          </label>
          <small class={styles.wide}>
            月末から1営業日目が最終営業日です。該当日がない月は飛ばします。
          </small>
        </>
      )}
      {!business() && (
        <label>
          休日の扱い
          <select
            value={field("adjust")}
            onChange={(e) => {
              const adjust = e.currentTarget.value;
              change({ adjust, calendar: adjust ? field("calendar") : "" });
            }}
          >
            {options(adjustments)}
          </select>
        </label>
      )}
      {usesCalendar() && (
        <label>
          営業日カレンダー
          <select
            value={field("calendar") || "0"}
            onChange={(e) =>
              change({ calendar: e.currentTarget.value === "0" ? "" : e.currentTarget.value })
            }
          >
            <option value="0">標準（土日・日本の祝日休み）</option>
            <For each={calendars().filter((c) => c.id !== 0)}>
              {(c) => <option value={String(c.id)}>{c.name}</option>}
            </For>
          </select>
          {error()}
        </label>
      )}
      <label>
        終了日（任意）
        <input
          type="date"
          min={props.due}
          value={field("until")}
          onInput={(e) => change({ until: e.currentTarget.value })}
        />
      </label>
      <div class={styles.wide}>
        <strong>次回以降の期限</strong>
        <p aria-live="polite">
          <For each={preview()?.dates ?? []}>
            {(date) => (
              <time datetime={date}>
                {date}（{weekdays[new Date(date).getUTCDay()]}）
              </time>
            )}
          </For>
          {notice()}
        </p>
        <small>入力した初回の期限はそのまま使います。完了ごとに次の1件が作成されます。</small>
      </div>
    </section>
  );
}
