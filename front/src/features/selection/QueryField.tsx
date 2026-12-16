import { createSignal } from "solid-js";
import { ItemPicker } from "./ItemPicker";

export function QueryField(props: { initial: string; field: string }) {
  const [query, setQuery] = createSignal(props.initial);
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
      <ItemPicker
        field={props.field}
        scope="all"
        label="配下で絞り込む"
        placeholder="項目名・ID で検索"
        action
        changed={(row) => {
          if (!row) return;
          const terms = query()
            .split(/\s+/)
            .filter((term) => term && !/^under:\d+$/.test(term));
          setQuery([...terms, "under:" + row.id].join(" "));
        }}
      />
    </>
  );
}
