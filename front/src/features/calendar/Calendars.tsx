import { createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Calendar } from "../../generated/bindings";
import { Icon } from "../../design/ui";
import { dismissBackdrop } from "../../design/dialog";
import ui from "../../design/components.module.css";
import styles from "./Calendar.module.css";
import { toggleDay, weekdays } from "./rule";

export function Calendars(props: { readOnly: boolean; closeNav: () => void }) {
  let dialog: HTMLDialogElement;
  const [rows, setRows] = createSignal<Calendar[]>([]);
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [draft, setDraft] = createSignal<Calendar>();
  function edit(c: Calendar) {
    setError("");
    setDraft(c);
  }
  function patch(changes: Partial<Calendar>) {
    setDraft((c) => ({ ...c!, ...changes }));
  }
  async function load(save?: Calendar) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      if (save) await api.POST("/api/calendar/save", { body: save }).then(unwrap);
      setDraft(undefined);
      setRows((await api.POST("/api/calendars", { body: {} }).then(unwrap)).calendars ?? []);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function exceptions(key: "open" | "holidays") {
    const title = key === "open" ? "振替出勤日・臨時営業日" : "追加の休業日";
    return (
      <label>
        {title}
        <textarea
          rows={3}
          value={(draft()?.[key] ?? []).join("\n")}
          placeholder={"2027-01-02\n2027-08-13..2027-08-16"}
          onInput={(e) => patch({ [key]: e.currentTarget.value.split("\n") })}
        />
      </label>
    );
  }
  function clean(values: string[] | null) {
    return (values ?? []).map((v) => v.trim()).filter(Boolean);
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          props.closeNav();
          dialog.showModal();
          void load();
        }}
      >
        <Icon name="schedule" />
        営業日カレンダー
      </button>
      <dialog
        class={styles.dialog}
        aria-label="営業日カレンダー"
        ref={(el) => {
          dialog = el;
        }}
        onClick={dismissBackdrop}
      >
        <header>
          <h2>営業日カレンダー</h2>
          <button type="button" aria-label="閉じる" onClick={() => dialog.close()}>
            ×
          </button>
        </header>
        {!draft() && (
          <>
            <p>指定しない場合は標準を使います。カレンダーの変更は次回分の作成から反映されます。</p>
            <For each={rows()}>
              {(c) => (
                <article>
                  <strong>{c.name}</strong>
                  <p>
                    {[..."1234560"]
                      .filter((k) => c.closed.includes(k))
                      .map((k) => weekdays[Number(k)] + "曜")
                      .concat(c.japan ? ["日本の祝日"] : [])
                      .join("・") || "定休なし"}
                  </p>
                  {!!c.holidays?.length && <p>休業日　{c.holidays.join("、")}</p>}
                  {!!c.open?.length && <p>営業日　{c.open.join("、")}</p>}
                  {!props.readOnly && (
                    <button
                      type="button"
                      disabled={busy()}
                      onClick={() => edit(c.id ? c : { ...c, name: "" })}
                    >
                      {c.id ? "編集" : "標準をもとに追加"}
                    </button>
                  )}
                </article>
              )}
            </For>
          </>
        )}
        {draft() && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const c = draft()!;
              void load({ ...c, holidays: clean(c.holidays), open: clean(c.open) });
            }}
          >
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
            <small>
              1行に1日ずつ入力します。期間は 2027-08-13..2027-08-16 のように指定できます。
            </small>
            {exceptions("holidays")}
            {exceptions("open")}
            <footer>
              <button
                type="button"
                onClick={() => {
                  setDraft(undefined);
                  setError("");
                }}
              >
                キャンセル
              </button>
              <button class={ui.primary} disabled={busy()} type="submit">
                保存
              </button>
            </footer>
          </form>
        )}
        {error() && <p role="alert">{error()}</p>}
      </dialog>
    </>
  );
}
