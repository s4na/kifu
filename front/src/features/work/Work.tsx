import { createEffect, createSignal, For, useContext } from "solid-js";
import { Action, Dialog } from "../../design/ui";
import { api, unwrap, message } from "../../api/client";
import type { Config, WorkLog, WorkReport } from "../../generated/bindings";
import { Profiles } from "../people/Profile";
import styles from "./Work.module.css";

const pad = (n: number) => String(n).padStart(2, "0");
const duration = (m: number) => Math.floor(m / 60) + ":" + pad(m % 60);
const stamp = (day: string, m: number) =>
  new Date(Date.parse(day + "T00:00Z") + m * 60000).toISOString().slice(0, 16);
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
  const [day, setDay] = createSignal(current + "-" + pad(today.getDate()));
  const [draft, setDraft] = createSignal<WorkLog>();
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [revision, refresh] = createSignal(0);
  let dialog: HTMLDialogElement;
  const writable = !props.config.read_only;
  const totals = () => report()?.totals ?? [];
  const logs = () => report()?.logs ?? [];
  const title = (w: WorkLog) => totals().find((t) => t.id === w.issue_id)?.title ?? "未割当";
  createEffect(
    () => ({ month: month(), user: user(), revision: revision() }),
    (q) => {
      let active = true;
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
        <h2>月間稼働表</h2>
        <Action onClick={() => move(-1)}>前月</Action>
        <strong>{month()}</strong>
        <Action onClick={() => move(1)}>翌月</Action>
        <select aria-label="メンバー" onChange={(e) => setUser(e.currentTarget.value)}>
          {users.map((u) => (
            <option value={u} selected={u === user()}>
              {profiles().get(u)?.nickname ?? u}
            </option>
          ))}
        </select>
        <strong>合計 {duration(report()?.minutes ?? 0)}</strong>
        {writable && (
          <Action variant="primary" onClick={() => add(day())}>
            作業を追加
          </Action>
        )}
      </header>
      {error() && !draft() && <p role="alert">{error()}</p>}
      <div class={styles.detail}>
        <strong>{day()}</strong>
        {segments(day(), logs()).map(({ log: w, a, b }) => (
          <span>
            {duration(a)}〜{duration(b)} {title(w)} {w.note}
            {writable && <Action onClick={() => edit(w)}>編集</Action>}
          </span>
        ))}
        {!segments(day(), logs()).length && "記録なし"}
      </div>
      {writable && (
        <small>
          青はイシューあり、茶色は未割当です。空き時間をドラッグして追加し、帯の端をドラッグして開始・終了を調整できます。
        </small>
      )}
      <div class={styles.scroll}>
        <div class={styles.row}>
          <span>日付</span>
          <div class={styles.axis}>
            {Array.from({ length: 25 }, (_, h) => (
              <span style={{ left: position(h * 60) }}>{h}</span>
            ))}
          </div>
          <span>時間</span>
        </div>
        <For each={days()}>
          {(d) => {
            const parts = () => segments(d, logs());
            const weekday = new Date(d + "T00:00Z").getUTCDay();
            return (
              <div
                class={styles.row}
                data-selected={day() === d}
                data-weekend={weekday === 0 || weekday === 6}
              >
                <Action onClick={() => setDay(d)}>
                  {d.slice(8)} {"日月火水木金土"[weekday]}
                </Action>
                <div class={styles.track} onPointerDown={(e) => drag(e, d)}>
                  {parts().map(({ log: w, a, b }) => (
                    <span
                      data-log={w.id}
                      data-assigned={!!w.issue_id}
                      title={w.start + " 〜 " + w.end + " " + title(w) + " " + (w.note ?? "")}
                      style={{ left: position(a), width: position(b - a) }}
                    />
                  ))}
                </div>
                <span>{duration(parts().reduce((sum, x) => sum + x.b - x.a, 0))}</span>
              </div>
            );
          }}
        </For>
      </div>
      <h3>イシューとプロジェクトの工数</h3>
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
                      #{t.id} {t.title} {t.archived && "（アーカイブ）"}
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
