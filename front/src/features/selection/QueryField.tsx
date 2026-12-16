import { createSignal } from "solid-js";
import type { Config } from "../../generated/bindings";
import { priorities } from "../../app/items";
import { ItemPicker } from "./ItemPicker";
import styles from "./QueryField.module.css";

export function QueryField(props: { initial: string; field: string; config: Config }) {
  const [query, setQuery] = createSignal(props.initial);
  const terms = () => query().split(/\s+/).filter(Boolean);
  function replace(match: RegExp, value: string) {
    const remaining = terms().filter((term) => !match.test(term));
    if (value) remaining.push(value);
    setQuery(remaining.join(" "));
  }

  const directory = props.config.directory;
  const assignee = /^(assignee|memberof):/;
  const priority = /^priority:/;
  const people = directory?.users ?? [];
  return (
    <>
      <label>
        クエリ
        <input
          name="query"
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
          placeholder="キーワード、タグ、ステータス"
        />
      </label>
      <div class={styles.filters}>
        {(props.config.me || people.length > 0) && (
          <label>
            担当者・所属
            <select
              value={terms().find((term) => assignee.test(term)) ?? ""}
              onChange={(e) => replace(assignee, e.currentTarget.value)}
            >
              <option value="">すべて</option>
              {props.config.me && <option value="assignee:me">自分の担当</option>}
              {directory?.teams?.map((team) => (
                <option value={"memberof:" + team.id}>チーム · {team.name}</option>
              ))}
              {directory?.groups?.map((group) => (
                <option value={"memberof:" + group.id}>グループ · {group.name}</option>
              ))}
              {people.map((user) => (
                <option value={"assignee:" + user.id}>
                  {user.nickname}（{user.email || user.id}）
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          優先度
          <select
            value={terms().find((term) => priority.test(term)) ?? ""}
            onChange={(e) => replace(priority, e.currentTarget.value)}
          >
            <option value="">すべて</option>
            {Object.entries(priorities).map(([id, name]) => (
              <option value={"priority:" + id}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <ItemPicker
        field={props.field}
        scope="all"
        label="配下で絞り込む"
        placeholder="項目名・ID で検索"
        action
        changed={(row) => {
          if (row) replace(/^under:\d+$/, "under:" + row.id);
        }}
      />
    </>
  );
}
