import { Menu, MenuTrigger, MenuContent, MenuItem } from "@ui-sdk/solid/menu";
import { update } from "../../api/client";
import { LoadMore } from "./LoadMore";
import { StatusPicker } from "./StatusPicker";
import { breakdown } from "./effort";
import { Schedule } from "./Schedule";
import { Gantt } from "./Gantt";
import { Tag } from "../../design/ui";
import { Board } from "./Board";
import { IssueTable } from "./IssueTable";
import type { Item } from "../../generated/bindings";
import { kinds } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import styles from "./IssuePanel.module.css";
export function IssuePanel(props: {
  workspace: Pick<
    Workspace,
    | "select"
    | "mode"
    | "edit"
    | "pending"
    | "openReviews"
    | "paging"
    | "sort"
    | "sortBy"
    | "issues"
    | "refresh"
    | "handleWriteError"
    | "query"
    | "all"
    | "error"
  >;
}) {
  const { select, mode, edit, issues, refresh, handleWriteError, query, all, error } =
    props.workspace;
  const tags = (i: Item) =>
    i.tags?.map((tag) => <Tag name={tag} onClick={() => select(tag, "tag:" + tag, mode())} />);
  const metadata = (i: Item, className: string) => (
    <div class={className}>
      {tags(i)}
      {!!i.assignments?.length && <small>{breakdown(i.assignments)}</small>}
      {i.resume_date && (
        <small>
          再開予定 <time datetime={i.resume_date}>{i.resume_date}</time>
        </small>
      )}
      {i.due && <small>期限 {i.due}</small>}
    </div>
  );
  const status = (i: Item, iconOnly = false) => (
    <StatusPicker
      iconOnly={iconOnly}
      label={i.title + " のステータス"}
      value={i.status ?? "backlog"}
      change={(status) =>
        update({ id: i.id, version: i.version, status })
          .then(() => refresh())
          .catch(handleWriteError)
      }
    />
  );
  const addChild = (i: Item) => (
    <button
      aria-label={i.title + " にサブイシューを追加"}
      onClick={() => edit({ kind: "issue", parent_id: i.id })}
    >
      ＋
    </button>
  );
  const card = (i: Item, day: string) => (
    <article class={styles.row} data-status={i.status}>
      {status(i, true)}
      <button class={styles.summary} onClick={() => edit(i)}>
        <span class={styles.title}>
          {i.title}
          {day === i.resume_date && <small>{day === i.due ? "再開・期限" : "再開予定"}</small>}
        </span>
        {!!i.assignments?.length && (
          <span class={styles.people}>{i.assignments.map((a) => a.user).join("・")}</span>
        )}
      </button>
      <Menu>
        <MenuTrigger class={styles.actions} aria-label={i.title + " の操作"}>
          …
        </MenuTrigger>
        <MenuContent class={styles.menu} align="end">
          <MenuItem onSelect={() => edit(i)}>#{i.id} を編集</MenuItem>
          <MenuItem onSelect={() => edit({ kind: "issue", parent_id: i.id })}>
            サブイシューを追加
          </MenuItem>
          {i.tags?.map((tag) => (
            <MenuItem onSelect={() => select(tag, "tag:" + tag, mode())}>
              「{tag}」で絞り込む
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </article>
  );
  function board() {
    if (mode() === "gantt") return <Gantt rows={issues()} edit={edit} />;

    if (mode() === "kanban")
      return (
        <Board
          rows={issues()}
          paging={props.workspace.paging}
          pending={props.workspace.pending}
          openReviews={props.workspace.openReviews}
          edit={edit}
          refresh={refresh}
          onError={handleWriteError}
          metadata={metadata}
        />
      );

    if (mode() === "list")
      return (
        <>
          {issues().length === 0 ? (
            <p>該当するイシューはありません。</p>
          ) : (
            <IssueTable
              sort={props.workspace.sort()}
              sortBy={props.workspace.sortBy}
              rows={issues()}
              edit={edit}
              tags={tags}
              status={status}
              addChild={addChild}
              rowClass={styles.row}
            />
          )}
          <LoadMore paging={props.workspace.paging} column="" />
        </>
      );
    return <Schedule rows={issues()} card={card} />;
  }
  return (
    <>
      <p role="alert">{error()}</p>
      {query() === "archived:true" &&
        all()
          .filter((i) => i.archived_at && i.kind !== "issue")
          .map((i) => (
            <button onClick={() => edit(i)}>
              {kinds[i.kind]} · {i.title}
            </button>
          ))}
      {board()}
    </>
  );
}
