import type { JSX } from "@solidjs/web";
import type { Item } from "../../generated/bindings";
import { tree } from "./tree";
import styles from "./IssueTable.module.css";

type Cell = (item: Item) => JSX.Element;
export function IssueTable(props: {
  rows: Item[];
  edit: (item: Item) => void;
  tags: Cell;
  status: Cell;
  addChild: Cell;
  rowClass: string;
}) {
  return (
    <div class={styles.scroll} role="region" aria-label="イシュー一覧" tabindex={0}>
      <table class={styles.table} aria-label="イシュー">
        <thead>
          <tr>
            <th scope="col">ID</th>
            <th scope="col">タイトル</th>
            <th scope="col">ステータス</th>
            <th scope="col">Todo</th>
            <th scope="col">タグ</th>
            <th scope="col">期限</th>
            <th scope="col" aria-label="サブイシューを追加"></th>
          </tr>
        </thead>
        <tbody>
          {tree(props.rows).map(({ item, depth }) => (
            <tr class={props.rowClass}>
              <td>
                <small>#{item.id}</small>
              </td>
              <th scope="row">
                <button
                  class={styles.title}
                  style={{ "margin-inline-start": Math.min(depth, 6) * 16 + "px" }}
                  onClick={() => props.edit(item)}
                >
                  {depth > 0 && <span aria-hidden="true" />}
                  {item.title}
                </button>
              </th>
              <td>{props.status(item)}</td>
              <td>
                {item.todos?.length
                  ? item.todos.filter((t) => t.done).length + " / " + item.todos.length
                  : "—"}
              </td>
              <td>
                <div class={styles.tags}>{item.tags?.length ? props.tags(item) : "—"}</div>
              </td>
              <td>{item.due ? <time datetime={item.due}>{item.due}</time> : "—"}</td>
              <td>{props.addChild(item)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
