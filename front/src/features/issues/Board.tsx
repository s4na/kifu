import { iconText } from "../../design/icons";
import { landCard } from "./motion";
import { LoadMore } from "./LoadMore";
import type { Paging } from "../../app/listing";
import type { JSX } from "@solidjs/web";
import type { Item, Status } from "../../generated/bindings";
import type { Draft } from "../../app/workspace";
import { Action, Icon } from "../../design/ui";
import { statuses } from "../../app/items";
import styles from "./Board.module.css";
import { Checklist } from "./Checklist";
import { For, Show } from "solid-js";
import { api, unwrap } from "../../api/client";
type ColumnEvent = DragEvent & { currentTarget: HTMLElement };
export function Board(props: {
  rows: Item[];
  readOnly?: boolean;
  paging?: Paging;
  pending?: (issueId: number) => number;
  openReviews?: (issueId: number) => void;
  edit: (draft: Draft) => void;
  refresh: () => Promise<void>;
  onError: (error: unknown) => void;
  metadata: (item: Item, className: string) => JSX.Element;
}) {
  let dragged: Item | undefined, board: HTMLDivElement;
  function clear() {
    board.querySelectorAll("[data-target], [data-before], [data-dragging]").forEach((el) => {
      el.removeAttribute("data-target");
      el.removeAttribute("data-before");
      el.removeAttribute("data-dragging");
    });
    dragged = undefined;
  }
  function preview(e: ColumnEvent) {
    if (!dragged) return;
    e.preventDefault();
    const column = e.currentTarget;
    const before = Array.from(
      column.querySelectorAll<HTMLElement>("article:not([data-dragging])"),
    ).find((el) => {
      const box = el.getBoundingClientRect();
      return e.clientY < box.top + box.height / 2;
    });
    board.querySelectorAll("[data-target], [data-before]").forEach((el) => {
      el.removeAttribute("data-target");
      el.removeAttribute("data-before");
    });
    column.setAttribute("data-target", "");
    before?.setAttribute("data-before", "");
    return Number(before?.dataset.id) || 0;
  }
  async function drop(e: ColumnEvent, status: Status) {
    if (!dragged) return;
    const { id, version } = dragged;
    const before_id = preview(e) || props.paging?.next(status);
    clear();
    try {
      await api.POST("/api/move", { body: { id, version, status, before_id } }).then(unwrap);
      await props.refresh();
      landCard(board, id, status);
    } catch (err) {
      props.onError(err);
    }
  }
  const group = (status: Status) =>
    props.rows
      .filter((i) => (i.status || "backlog") === status)
      .sort((a, b) => (a.board_order || Infinity) - (b.board_order || Infinity) || a.id - b.id);
  return (
    <div
      class={styles.kanban}
      ref={(el) => {
        board = el;
      }}
    >
      {(Object.keys(statuses) as Status[]).map((status) => (
        <section data-column={status} onDragOver={preview} onDrop={(e) => drop(e, status)}>
          <h3>{statuses[status]}</h3>
          <For each={group(status)}>
            {(i) => (
              <article
                data-id={i.id}
                draggable={props.readOnly ? "false" : "true"}
                onDragStart={(e) => {
                  if (props.readOnly) return;
                  dragged = i;
                  e.dataTransfer!.setData("text/plain", String(i.id));
                  e.dataTransfer!.effectAllowed = "move";
                  e.currentTarget.setAttribute("data-dragging", "");
                }}
                onDragEnd={clear}
              >
                {i.kind === "issue" && (
                  <small class={styles.project} title={i.project_title || "プロジェクト未設定"}>
                    <Icon name="project" size={14} />
                    <span>
                      {i.project_title ? iconText(i.project_title) : "プロジェクト未設定"}
                    </span>
                  </small>
                )}
                <div class={styles.heading}>
                  <Action class={styles.title} onClick={() => props.edit(i)}>
                    {iconText(i.title)}
                  </Action>
                  <Show when={props.pending?.(i.id)}>
                    {(count) => (
                      <Action
                        class={styles.pending}
                        icon="review"
                        label={`${i.title} の確認事項を開く（未確認${count()}件）`}
                        onClick={() => props.openReviews?.(i.id)}
                      >
                        {count()}
                      </Action>
                    )}
                  </Show>
                </div>
                {!!i.todos?.length && (
                  <Checklist item={i} readOnly={props.readOnly} onError={props.onError} />
                )}
                <div class={styles.footer}>
                  {props.metadata(i, styles.metadata)}
                  {i.kind === "issue" && !props.readOnly && (
                    <Action
                      class={styles.subissue}
                      aria-label={i.title + " にサブイシューを追加"}
                      onClick={() => props.edit({ kind: "issue", parent_id: i.id })}
                    >
                      ＋
                    </Action>
                  )}
                </div>
              </article>
            )}
          </For>
          {props.paging && <LoadMore paging={props.paging} column={status} />}
        </section>
      ))}
    </div>
  );
}
