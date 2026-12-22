import { createSignal } from "solid-js";
import { Action } from "../../design/ui";
import type { Item } from "../../generated/bindings";
import { nextSort, type Column, type Sort } from "./sort";

interface Props {
  sort?: Sort;
  sortBy: (column: Column) => void;
}

export function OrderButton(props: Props) {
  return (
    <Action onClick={() => props.sortBy("order")}>
      並び順 {props.sort ? (props.sort.column === "order" ? "↓" : "↕") : "↑"}
    </Action>
  );
}

export function UpdatedHeader(props: Props) {
  const direction = () => (props.sort?.column === "updated_at" ? props.sort.direction : undefined);
  return (
    <th scope="col" aria-sort={direction()}>
      <Action onClick={() => props.sortBy("updated_at")}>
        最終更新
        <span aria-hidden="true">
          {direction() === "ascending" ? "↑" : direction() === "descending" ? "↓" : "↕"}
        </span>
      </Action>
    </th>
  );
}

const date = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short" });
const timestamp = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "medium" });
export function UpdatedAt(props: { item: Item }) {
  return (
    <td data-label="更新">
      {props.item.updated_at ? (
        <time
          datetime={props.item.updated_at}
          title={timestamp.format(new Date(props.item.updated_at))}
        >
          {date.format(new Date(props.item.updated_at))}
        </time>
      ) : (
        "—"
      )}
    </td>
  );
}

// Directory rows arrive in saved order, before the visible range is selected.
export function createDirectorySort<T>(
  source: () => T[],
  item: (row: T) => Item,
  initial?: Sort,
  save?: (sort?: Sort) => void,
) {
  const [sort, setSort] = createSignal<Sort | undefined>(initial);
  function sortBy(column: Column) {
    const next = nextSort(sort(), column);
    setSort(next);
    save?.(next);
  }
  function rows() {
    const current = sort();
    if (!current) return source();
    if (current.column === "order") return source().toReversed();
    return source().toSorted((a, b) => {
      // Retain sub-millisecond precision and compare variable-length UTC fractions.
      const left = item(a).updated_at?.replace(/Z$/, "");
      const right = item(b).updated_at?.replace(/Z$/, "");
      if (!left || !right) return Number(!!right) - Number(!!left);
      const cmp = left < right ? -1 : left > right ? 1 : 0;
      return current.direction === "ascending" ? cmp : -cmp;
    });
  }
  return { sort, sortBy, rows };
}
