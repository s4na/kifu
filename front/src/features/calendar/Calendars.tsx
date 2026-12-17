import { createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Calendar } from "../../generated/bindings";
import { guardChanges } from "../../app/navigation";
import ui from "../../design/components.module.css";
import styles from "./Calendar.module.css";
import { toggleDay, weekdays } from "./rule";
import { MonthCard } from "./MonthCard";
import { localDate } from "./month";

export function Calendars(props: { readOnly: boolean }) {
  const [notice, setNotice] = createSignal("");
  let dirty = false;

  const [rows, setRows] = createSignal<Calendar[]>([]);
  const [selected, setSelected] = createSignal(0);
  const [month, setMonth] = createSignal(localDate(new Date()).slice(0, 7));
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [draft, setDraft] = createSignal<Calendar>();
  guardChanges(() => dirty);
  const current = () => draft() ?? rows().find((c) => c.id === selected());
  function edit(c?: Calendar) {
    setError("");
    dirty = false;
    setNotice("");
    setDraft(c);
  }
  function patch(changes: Partial<Calendar>) {
    dirty = true;
    setDraft((c) => ({ ...c!, ...changes }));
  }
  async function load(save?: Calendar) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      if (save) {
        const saved = await api.POST("/api/calendar/save", { body: save }).then(unwrap);
        setRows((list) =>
          save.id ? list.map((c) => (c.id === saved.id ? saved : c)) : [...list, saved],
        );
        setSelected(saved.id);
        dirty = false;
        setDraft(undefined);
        setNotice("保存しました。");
      } else {
        setRows((await api.POST("/api/calendars", { body: {} }).then(unwrap)).calendars ?? []);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  queueMicrotask(() => void load());
  return (
    <main class={styles.page}>
      <h2>営業日カレンダー</h2>
      {busy() && !current() && <p role="status">読み込み中…</p>}
      {current() && (
        <form
          inert={busy()}
          onSubmit={(e) => {
            e.preventDefault();
            if (draft()) void load(draft());
          }}
        >
          {!draft() && (
            <>
              <div class={styles.choose}>
                <select
                  aria-label="カレンダーを選択"
                  value={String(selected())}
                  onChange={(e) => {
                    setNotice("");
                    setSelected(Number(e.currentTarget.value));
                  }}
                >
                  <For each={rows()}>{(c) => <option value={String(c.id)}>{c.name}</option>}</For>
                </select>
                {!props.readOnly && (
                  <button
                    type="button"
                    class={ui.primary}
                    onClick={() => edit(selected() ? current() : { ...current()!, name: "" })}
                  >
                    {selected() ? "編集" : "標準をもとに追加"}
                  </button>
                )}
              </div>
              <small>
                定休日　
                {[..."1234560"]
                  .filter((k) => current()!.closed.includes(k))
                  .map((k) => weekdays[Number(k)] + "曜")
                  .concat(current()!.japan ? ["日本の祝日"] : [])
                  .join("・") || "なし"}
              </small>
            </>
          )}
          {draft() && (
            <>
              <label>
                カレンダー名
                <input
                  required
                  maxlength={80}
                  value={draft()!.name}
                  placeholder="例　会社の営業日"
                  onInput={(e) => patch({ name: e.currentTarget.value })}
                />
              </label>
              <div>
                定休日
                <div class={styles.days}>
                  {[..."1234560"].map((k) => (
                    <button
                      type="button"
                      aria-pressed={draft()!.closed.includes(k) ? "true" : "false"}
                      onClick={() => patch({ closed: toggleDay(draft()!.closed, k) })}
                    >
                      {weekdays[Number(k)]}
                    </button>
                  ))}
                </div>
              </div>
              <label class={styles.check}>
                <input
                  type="checkbox"
                  checked={draft()!.japan}
                  onChange={(e) => patch({ japan: e.currentTarget.checked })}
                />
                日本の祝日・振替休日を休みにする
              </label>
            </>
          )}
          <MonthCard
            calendar={current()!}
            month={month()}
            go={setMonth}
            patch={patch}
            editing={!!draft()}
          />
          {!draft() && (
            <small>指定しない場合は標準を使います。変更は次回分の作成から反映されます。</small>
          )}
          {draft() && (
            <footer>
              <button type="button" onClick={() => edit()}>
                キャンセル
              </button>
              <button class={ui.primary} disabled={busy()} type="submit">
                保存
              </button>
            </footer>
          )}
        </form>
      )}
      {error() && <p role="alert">{error()}</p>}
      {notice() && <p role="status">{notice()}</p>}
    </main>
  );
}
