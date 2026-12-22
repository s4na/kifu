import { iconText } from "../../design/icons";
import type { createOrderActions } from "../../app/order";
import { UpdatedAt, UpdatedHeader } from "./ListSort";
import { Action } from "../../design/ui";
import { recurrenceLabel } from "../calendar/rule";
import { priorities } from "../../app/items";
import { Profile } from "../people/Profile";
import { totalHours } from "./effort";
import { PlannedDates } from "../sprints/PlannedDates";
import { columns, type Column, type Sort } from "./sort";
import type { JSX } from "@solidjs/web";
import type { Item } from "../../generated/bindings";
import { For, createMemo } from "solid-js";
import styles from "./IssueTable.module.css";

type Cell = (item: Item) => JSX.Element;
export function IssueTable(props: {
  rows: Item[];
  sort?: Sort;
  sortBy: (column: Column) => void;
  edit: (item: Item) => void;
  tags: Cell;
  status: Cell;
  addChild?: Cell;
  order?: ReturnType<typeof createOrderActions>;
  showOrderButtons: boolean;
  showDetails: boolean;
  showAssignments: boolean;
  rowClass: string;
}) {
  const hidden = (column: Column) => {
    if (column === "assignments") return !props.showAssignments;
    return (
      !props.showDetails &&
      column !== props.sort?.column &&
      ["id", "tags", "priority"].includes(column)
    );
  };
  // The server returns parents before children, even across page boundaries.
  const depths = createMemo(() => {
    const levels = new Map<number, number>();
    for (const row of props.rows) levels.set(row.id, (levels.get(row.parent_id ?? 0) ?? -1) + 1);
    return levels;
  });
  return (
    <div class={styles.scroll} role="region" aria-label="イシュー一覧" tabindex={0}>
      <table class={styles.table} aria-label="イシュー">
        <thead>
          <tr>
            {columns.map(([column, label]) => {
              const direction = () =>
                props.sort?.column === column ? props.sort.direction : undefined;
              return (
                <th scope="col" aria-sort={direction()} hidden={hidden(column)}>
                  <Action onClick={() => props.sortBy(column)}>
                    {label}
                    <span aria-hidden="true">
                      {direction() === "ascending" ? "↑" : direction() === "descending" ? "↓" : "↕"}
                    </span>
                  </Action>
                </th>
              );
            })}
            <UpdatedHeader sort={props.sort} sortBy={props.sortBy} />
            {props.addChild && <th scope="col" aria-label="サブイシューを追加"></th>}
          </tr>
        </thead>
        <tbody>
          <For each={props.rows}>
            {(item) => {
              const depth = depths().get(item.id) ?? 0;
              return (
                <tr
                  class={props.rowClass}
                  {...props.order?.drag(item)}
                  onClick={(event) => {
                    if (event.target.closest('button, select, [role="listbox"]')) return;
                    if (window.getSelection()?.type === "Range") return;
                    props.edit(item);
                  }}
                >
                  <td hidden={hidden("id")} class={styles.id}>
                    {item.id}
                  </td>
                  <th scope="row">
                    {props.showOrderButtons && props.order?.buttons(item)}
                    <Action
                      class={styles.title}
                      style={{ "margin-inline-start": `calc(${Math.min(depth, 6)} * var(--s4))` }}
                      onClick={() => props.edit(item)}
                    >
                      {depth > 0 && <span aria-hidden="true" />}
                      {iconText(item.title)}
                    </Action>
                    <div
                      style={{ "margin-inline-start": `calc(${Math.min(depth, 6)} * var(--s4))` }}
                    >
                      {item.archive_reason && <small>{item.archive_reason}</small>}
                      <PlannedDates item={item} />
                      {item.resume_date && (
                        <small>
                          再開予定 <time datetime={item.resume_date}>{item.resume_date}</time>
                        </small>
                      )}
                    </div>
                  </th>
                  <td class={styles.status}>{props.status(item)}</td>
                  <td class={styles.number}>
                    {item.todos?.length
                      ? item.todos.filter((t) => t.done).length + " / " + item.todos.length
                      : "—"}
                  </td>
                  <td hidden={hidden("tags")}>
                    <div class={styles.tags}>{item.tags?.length ? props.tags(item) : "—"}</div>
                  </td>
                  <td hidden={hidden("priority")} data-priority={item.priority}>
                    {item.priority ? priorities[item.priority] : "—"}
                  </td>
                  <td class={styles.people} hidden={!props.showAssignments}>
                    {item.effort?.length
                      ? item.effort.map((row) => (
                          <div>
                            <Profile id={row.user} /> 
                            {(item.effort?.length ?? 0) > 1 && (
                              <span class={styles.number}>{row.actual_hours}h</span>
                            )}
                          </div>
                        ))
                      : "—"}
                  </td>
                  <td class={styles.number} hidden={hidden("hours")}>
                    {item.effort?.length ? totalHours(item.effort) + "h" : "—"}
                  </td>
                  <td class={styles.number}>
                    {item.due ? <time datetime={item.due}>{item.due}</time> : "—"}
                    {item.recurrence && (
                      <small class={styles.recurrence}>{recurrenceLabel(item.recurrence)}</small>
                    )}
                  </td>
                  <UpdatedAt item={item} />
                  {props.addChild && <td>{props.addChild(item)}</td>}
                </tr>
              );
            }}
          </For>
        </tbody>
      </table>
    </div>
  );
}
