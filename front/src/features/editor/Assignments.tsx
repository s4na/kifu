import { For } from "solid-js";
import type { Assignment } from "../../generated/bindings";
import { totalHours } from "../issues/effort";
import styles from "./Assignments.module.css";
export function Assignments(props: {
  users: string[];
  rows: Assignment[];
  change: (rows: Assignment[]) => void;
}) {
  const unused = () => props.users.filter((user) => !props.rows.some((row) => row.user === user));
  return (
    <fieldset class={styles.assignments}>
      <legend>担当者と工数</legend>
      <For each={props.rows.map((r) => r.user)}>
        {(user) => (
          <div class={styles.row}>
            <span>{user}</span>
            <input
              aria-label={user + " の工数（時間）"}
              type="number"
              min="0"
              step="any"
              required
              defaultValue={String(props.rows.find((r) => r.user === user)?.hours ?? 0)}
              onInput={(e) => {
                const hours = e.currentTarget.valueAsNumber;
                props.change(
                  props.rows.map((row) =>
                    row.user === user ? { user, hours: Number.isFinite(hours) ? hours : 0 } : row,
                  ),
                );
              }}
            />
            時間
            <button
              type="button"
              aria-label={user + " を担当から外す"}
              onClick={() => props.change(props.rows.filter((row) => row.user !== user))}
            >
              ×
            </button>
          </div>
        )}
      </For>
      <div class={styles.footer}>
        {unused().length > 0 && (
          <select
            aria-label="担当者を追加"
            onChange={(e) => {
              const user = e.currentTarget.value;
              if (user) {
                e.currentTarget.value = "";
                props.change([...props.rows, { user, hours: 0 }]);
              }
            }}
          >
            <option value="">＋ 担当者を追加</option>
            {unused().map((user) => (
              <option value={user}>{user}</option>
            ))}
          </select>
        )}
        {!props.users.length && <span>~/kifu.yaml の users に担当者を登録できます。</span>}
        {!!props.rows.length && <output>合計 {totalHours(props.rows)} 時間</output>}
      </div>
    </fieldset>
  );
}
