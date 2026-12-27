import { CountProgress } from "../../design/CountProgress";
import type { Item } from "../../generated/bindings";

export function TodoProgress(props: { item: Item; empty?: string }) {
  return (
    <CountProgress
      layout="compact"
      label={props.item.title + " のTODOの進捗"}
      done={props.item.todos?.filter((t) => t.done).length ?? 0}
      total={props.item.todos?.length ?? 0}
      empty={props.empty}
    />
  );
}
