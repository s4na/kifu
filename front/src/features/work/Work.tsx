import { iconText } from "../../design/icons";
import { createEffect, createMemo, createSignal, For, useContext } from "solid-js";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { Action, Dialog, ViewTabs } from "../../design/ui";
import { api, unwrap, message } from "../../api/client";
import type { Config, WorkLog, WorkReport } from "../../generated/bindings";
import { Profiles } from "../people/Profile";
import styles from "./Work.module.css";

const pad = (n: number) => String(n).padStart(2, "0");
const duration = (m: number) => Math.floor(m / 60) + ":" + pad(m % 60);
const elapsed = (m: number) =>
  (m >= 60 ? Math.floor(m / 60) + "時間" : "") + (m % 60 ? (m % 60) + "分" : "");
const stamp = (day: string, m: number) =>
  new Date(Date.parse(day + "T00:00Z") + m * 60000).toISOString().slice(0, 16);
const weekdays = "日月火水木金土";
const weekday = (d: string) => new Date(d + "T00:00Z").getUTCDay();
const views = [
  { key: "gantt", title: "時間軸", mode: "gantt" },
  { key: "schedule", title: "月表示", mode: "schedule" },
];
const position = (m: number) => m / 14.4 + "%";
function segments(day: string, logs: WorkLog[]) {
  const base = Date.parse(day + "T00:00Z");
  const offset = (t: string) => (Date.parse(t + "Z") - base) / 60000;
  return logs
    .map((log) => ({ log, a: Math.max(0, offset(log.start)), b: Math.min(1440, offset(log.end)) }))
    .filter((x) => x.b > x.a);
}

export function Work(props: { config: Config }) {
  const today = new Date();
  const current = today.getFullYear() + "-" + pad(today.getMonth() + 1);
  const users = props.config.users ?? [];
  const profiles = useContext(Profiles);
  const [user, setUser] = createSignal(props.config.me || users[0] || "");
  const [month, setMonth] = createSignal(current);
  const [report, setReport] = createSignal<WorkReport>();
  const todayKey = current + "-" + pad(today.getDate());
  const [day, setDay] = createSignal(todayKey);
  const [view, setView] = createSignal("gantt");
  const [draft, setDraft] = createSignal<WorkLog>();
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [revision, refresh] = createSignal(0);
  let dialog: HTMLDialogElement;
  const writable = !props.config.read_only;
  const totals = () => report()?.totals ?? [];
  const logs = () => report()?.logs ?? [];
  const titles = createMemo(() => new Map(totals().map((t) => [t.id, t.title])));
  const title = (w: WorkLog) => titles().get(w.issue_id ?? 0) ?? "未割当";
  const [preview, setPreview] = createSignal<{ day: string; log: WorkLog; below: boolean }>();
  function showPreview(target: HTMLElement, day: string, log: WorkLog) {
    setPreview({ day, log, below: target.getBoundingClientRect().top < 150 });
  }
  const hidePreview = () => setPreview(undefined);
  createEffect(
    () => ({ month: month(), user: user(), revision: revision() }),
    (q) => {
      let active = true;
      hidePreview();
      setReport(undefined);
      setError("");
      if (q.user)
        void api
          .POST("/api/work", { body: { month: q.month, user: q.user } })
          .then(unwrap)
          .then((r) => {
            if (active) setReport(r);
          })
          .catch((e) => {
            if (active) setError(message(e));
          });
      else setError("メンバーを登録してください");
      return () => {
        active = false;
      };
    },
  );
  function move(n: number) {
    const d = new Date(month() + "-01T00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    const m = d.toISOString().slice(0, 7);
    setMonth(m);
    setDay(m + "-01");
  }
  const days = () =>
    Array.from(
      {
        length: new Date(
          Date.UTC(Number(month().slice(0, 4)), Number(month().slice(5)), 0),
        ).getUTCDate(),
      },
      (_, i) => month() + "-" + pad(i + 1),
    );
  const records = createMemo(
    () => new Map(days().map((d) => [d, segments(d, logs()).sort((a, b) => a.a - b.a)])),
  );
  const entries = (d: string) => records().get(d) ?? [];
  function summary(d: string) {
    const parts = entries(d);
    if (parts.length !== 1) return parts.length + "件の記録";
    const w = parts[0].log;
    return w.issue_id ? title(w) : w.note || "未割当";
  }
  const total = (d: string) => entries(d).reduce((sum, x) => sum + x.b - x.a, 0);
  const selectedDate = () =>
    Number(day().slice(5, 7)) +
    "月" +
    Number(day().slice(8)) +
    "日（" +
    weekdays[weekday(day())] +
    "）";
  function edit(w: WorkLog) {
    if (!writable) return;
    setError("");
    setDraft(w);
    dialog.showModal();
  }
  function add(d: string, a = 540, b = 600) {
    edit({ user: user(), start: stamp(d, a), end: stamp(d, b) });
  }
  async function save(w: WorkLog, remove = false) {
    if (busy()) return;
    setBusy(true);
    try {
      if (remove && w.id) await api.POST("/api/work/delete", { body: { id: w.id } }).then(unwrap);
      else await api.POST("/api/work/save", { body: w }).then(unwrap);
      dialog.close();
      refresh((v) => v + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function drag(e: PointerEvent, d: string) {
    if (e.button !== 0) return;
    hidePreview();
    setDay(d);
    if (!writable) return;
    const track = e.currentTarget as HTMLElement;
    const box = track.getBoundingClientRect();
    const minute = (x: number) =>
      Math.round(Math.max(0, Math.min(1, (x - box.left) / box.width)) * 1440);
    const a = minute(e.clientX);
    const w = logs().find((l) => String(l.id) === (e.target as HTMLElement).dataset.log);
    const start =
      w &&
      Math.abs(Date.parse(w.start + "Z") - Date.parse(stamp(d, a) + "Z")) <
        Math.abs(Date.parse(w.end + "Z") - Date.parse(stamp(d, a) + "Z"));
    track.setPointerCapture(e.pointerId);
    track.onpointerup = (up) => {
      track.onpointerup = null;
      const b = minute(up.clientX);
      if (w)
        edit(
          Math.abs(e.clientX - up.clientX) < 3
            ? w
            : { ...w, [start ? "start" : "end"]: stamp(d, b) },
        );
      else if (a !== b) add(d, Math.min(a, b), Math.max(a, b));
    };
  }
  return (
    <main class={styles.page}>
      <header>
        <h2>カレンダー</h2>
        <span class={styles.monthTotal}>
          月の合計 <strong>{duration(report()?.minutes ?? 0)}</strong>
        </span>
        <select aria-label="メンバー" onChange={(e) => setUser(e.currentTarget.value)}>
          {users.map((u) => (
            <option value={u} selected={u === user()}>
              {profiles().get(u)?.nickname ?? u}
            </option>
          ))}
        </select>
      </header>
      {error() && !draft() && <p role="alert">{error()}</p>}
      <Tabs
        value={view()}
        onValueChange={(value) => {
          hidePreview();
          if (value) setView(value);
        }}
      >
        <div class={styles.toolbar}>
          <strong>
            {month().slice(0, 4)}年{Number(month().slice(5))}月
          </strong>
          <Action label="前月" onClick={() => move(-1)}>
            ‹
          </Action>
          <Action label="翌月" onClick={() => move(1)}>
            ›
          </Action>
          <Action
            onClick={() => {
              setMonth(current);
              setDay(todayKey);
            }}
          >
            今日
          </Action>
          <ViewTabs
            group="calendar"
            user={props.config.me}
            items={views}
            selected={view()}
            mode={view()}
          />
        </div>
        <div class={styles.layout} data-view={view()}>
          <TabsPanel value="schedule">
            <div class={styles.grid}>
              {Array.from(weekdays, (w) => (
                <span>{w}</span>
              ))}
              {Array.from({ length: weekday(days()[0]) }, () => (
                <span />
              ))}
              <For each={days()}>
                {(d) => (
                  <Action
                    class={styles.cell}
                    aria-pressed={day() === d ? "true" : "false"}
                    aria-current={d === todayKey ? "date" : undefined}
                    onClick={() => setDay(d)}
                  >
                    <span>{Number(d.slice(8))}</span>
                    {total(d) > 0 && (
                      <strong>
                        <small>{summary(d)}</small>
                        {duration(total(d))}
                      </strong>
                    )}
                  </Action>
                )}
              </For>
              {Array.from({ length: 6 - weekday(days()[days().length - 1]) }, () => (
                <span />
              ))}
            </div>
          </TabsPanel>
          <TabsPanel value="gantt">
            {writable && <p>空き時間をドラッグして追加し、帯の端をドラッグして長さを変えます。</p>}
            <div class={styles.scroll}>
              <div class={styles.row}>
                <span>日付</span>
                <div class={styles.axis}>
                  {Array.from({ length: 9 }, (_, h) => (
                    <span style={{ left: position(h * 180) }}>{h * 3}</span>
                  ))}
                </div>
                <span>合計</span>
              </div>
              <For each={days()}>
                {(d) => {
                  const wd = weekday(d);
                  return (
                    <div
                      class={styles.row}
                      data-selected={day() === d}
                      data-weekend={wd === 0 || wd === 6}
                    >
                      <Action onClick={() => setDay(d)}>
                        {d.slice(8)} {weekdays[wd]}
                      </Action>
                      <div class={styles.track} onPointerDown={(e) => drag(e, d)}>
                        {entries(d).map(({ log: w, a, b }) => (
                          <>
                            <span
                              class={styles.bar}
                              data-log={w.id}
                              data-assigned={!!w.issue_id}
                              role="img"
                              tabindex={0}
                              aria-label={
                                title(w) +
                                " " +
                                duration(a) +
                                "〜" +
                                duration(b) +
                                " " +
                                (w.note ?? "")
                              }
                              style={{ left: position(a), width: `calc(${position(b - a)} - 2px)` }}
                              onPointerEnter={(e) => {
                                if (e.pointerType !== "touch" && !e.buttons)
                                  showPreview(e.currentTarget, d, w);
                              }}
                              onPointerLeave={hidePreview}
                              onFocus={(e) => {
                                if (e.currentTarget.matches(":focus-visible"))
                                  showPreview(e.currentTarget, d, w);
                              }}
                              onBlur={hidePreview}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") hidePreview();
                              }}
                            />
                            {preview()?.day === d && preview()?.log === w && (
                              <span
                                class={styles.tip}
                                role="tooltip"
                                data-below={preview()?.below || undefined}
                                style={{
                                  left:
                                    "clamp(0px, calc(" +
                                    position((a + b) / 2) +
                                    " - 120px), max(0px, 100% - 240px))",
                                }}
                              >
                                <strong>{title(w)}</strong>
                                {w.note && <span>{w.note}</span>}
                                <span>
                                  {duration(a)} – {duration(b)} ・ {elapsed(b - a)}
                                </span>
                              </span>
                            )}
                          </>
                        ))}
                      </div>
                      <span>{total(d) ? duration(total(d)) : ""}</span>
                    </div>
                  );
                }}
              </For>
            </div>
          </TabsPanel>
          <section class={styles.detail}>
            <header>
              <strong>{selectedDate()}</strong>
              <span>{duration(total(day()))}</span>
            </header>
            <For each={entries(day())} fallback={<p>この日の記録はありません。</p>}>
              {({ log: w, a, b }) => (
                <div class={styles.entry}>
                  <div>
                    <span>
                      {duration(a)} – {duration(b)} ・ {elapsed(b - a)}
                    </span>
                    {writable && <Action onClick={() => edit(w)}>編集</Action>}
                  </div>
                  <strong>{title(w)}</strong>
                  {w.note && <div>{w.note}</div>}
                </div>
              )}
            </For>
            {writable && (
              <Action icon="plus" onClick={() => add(day())}>
                記録を追加
              </Action>
            )}
          </section>
        </div>
      </Tabs>
      <h3>作業時間の内訳</h3>
      <p>
        当月はログのみ。累計はイシューごとにログを優先し、ログがない場合は直接入力した実績を使います。
      </p>
      {["project", "issue"].map((kind) => (
        <section>
          <h4>{kind === "project" ? "プロジェクト" : "イシュー"}</h4>
          <table>
            <thead>
              <tr>
                <th>名前</th>
                <th>当月</th>
                <th>累計（時間）</th>
              </tr>
            </thead>
            <tbody>
              {totals()
                .filter((t) => t.kind === kind && (t.minutes || t.lifetime_hours))
                .map((t) => (
                  <tr>
                    <td>
                      {kind === "issue" && "#" + t.id + " "}
                      {iconText(t.title)} {t.archived && "（アーカイブ）"}
                    </td>
                    <td>{duration(t.minutes)}</td>
                    <td>{Number(t.lifetime_hours.toFixed(4))}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ))}
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="作業ログ"
        onClose={() => {
          setDraft(undefined);
          setError("");
        }}
      >
        <For each={draft() ? [draft()!] : []}>
          {(w) => (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save({
                  ...w,
                  start: String(f.get("start")),
                  end: String(f.get("end")),
                  note: String(f.get("note")),
                  issue_id: Number(f.get("issue")),
                });
              }}
            >
              <h2>作業ログ</h2>
              <label>
                開始
                <input type="datetime-local" name="start" required defaultValue={w.start} />
              </label>
              <label>
                終了
                <input type="datetime-local" name="end" required defaultValue={w.end} />
              </label>
              <label>
                イシュー
                <select name="issue">
                  <option value="0">未割当</option>
                  {totals()
                    .filter((t) => t.kind === "issue" && (!t.archived || w.issue_id === t.id))
                    .map((t) => (
                      <option value={t.id} selected={w.issue_id === t.id}>
                        #{t.id} {t.title}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                メモ
                <input name="note" defaultValue={w.note ?? ""} />
              </label>
              <p role="alert">{error()}</p>
              <header>
                {w.id && (
                  <Action
                    disabled={busy()}
                    onClick={() => {
                      if (window.confirm("この作業ログを削除しますか？")) void save(w, true);
                    }}
                  >
                    削除
                  </Action>
                )}
                <Action onClick={() => dialog.close()}>キャンセル</Action>
                <Action type="submit" disabled={busy()} variant="primary">
                  保存
                </Action>
              </header>
            </form>
          )}
        </For>
      </Dialog>
    </main>
  );
}
