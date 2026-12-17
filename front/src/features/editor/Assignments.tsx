import { Action } from "../../design/ui";
import { Profile, Profiles } from "../people/Profile";
import { For, useContext } from "solid-js";
import type { Assignment } from "../../generated/bindings";
import { totalHours } from "../issues/effort";
import styles from "./Assignments.module.css";
export function Assignments(props: {
  users: string[];
  rows: Assignment[];
  change: (rows: Assignment[]) => void;
}) {
  const profiles = useContext(Profiles);
  const label = (id: string) => profiles().get(id)?.nickname ?? id;
  const option = (id: string) => {
    const user = profiles().get(id);
    return user ? user.nickname + "（" + (user.email || id) + "）" : id;
  };
  const unused = () => props.users.filter((user) => !props.rows.some((row) => row.user === user));
  // Keep an unrecorded personal issue unassigned until the first entry.
  if (
    props.users.length === 1 &&
    props.users[0] === "自分" &&
    props.rows.every((r) => r.user === "自分")
  ) {
    return (
      <label class={styles.row}>
        <span>実績工数</span>
        <input
          type="number"
          min="0"
          step="any"
          placeholder="未入力"
          defaultValue={props.rows[0]?.actual_hours?.toString() ?? ""}
          onInput={(e) => {
            const hours = e.currentTarget.valueAsNumber;
            props.change(Number.isFinite(hours) ? [{ user: "自分", actual_hours: hours }] : []);
          }}
        />
        時間
      </label>
    );
  }
  return (
    <fieldset class={styles.assignments}>
      <legend>担当者と実績工数</legend>
      <For each={props.rows.map((r) => r.user)}>
        {(user) => (
          <div class={styles.row}>
            <span>
              <Profile id={user} />
            </span>
            <input
              aria-label={label(user) + " の実績工数（時間）"}
              type="number"
              min="0"
              step="any"
              required
              defaultValue={String(props.rows.find((r) => r.user === user)?.actual_hours ?? 0)}
              onInput={(e) => {
                const hours = e.currentTarget.valueAsNumber;
                props.change(
                  props.rows.map((row) =>
                    row.user === user
                      ? { user, actual_hours: Number.isFinite(hours) ? hours : 0 }
                      : row,
                  ),
                );
              }}
            />
            時間
            <Action
              type="button"
              aria-label={label(user) + " を担当から外す"}
              onClick={() => props.change(props.rows.filter((row) => row.user !== user))}
            >
              ×
            </Action>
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
                props.change([...props.rows, { user, actual_hours: 0 }]);
              }
            }}
          >
            <option value="">＋ 担当者を追加</option>
            {unused().map((user) => (
              <option value={user}>{option(user)}</option>
            ))}
          </select>
        )}
        {!props.users.length && <span>~/kifu.yaml の users に担当者を登録できます。</span>}
        {!!props.rows.length && <output>合計 {totalHours(props.rows)} 時間</output>}
      </div>
    </fieldset>
  );
}
