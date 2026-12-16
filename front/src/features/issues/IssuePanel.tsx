import { Tag } from "../../design/ui";
import { Board } from "./Board";
import { IssueTable } from "./IssueTable";
import type { Item, Status } from "../../generated/bindings";
import { options, kinds, statuses } from "../../app/items";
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
    | "mutate"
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
  const { select, mode, edit, mutate, issues, refresh, handleWriteError, query, all, error } =
    props.workspace;
  const tags = (i: Item) =>
    i.tags?.map((tag) => (
      <Tag name={tag} onClick={() => select("#" + tag, "tag:" + tag, mode())} />
    ));
  const metadata = (i: Item, className = styles.metadata) => (
    <div class={className}>
      {tags(i)}
      <small>{i.due}</small>
    </div>
  );
  const status = (i: Item) => (
    <select
      aria-label={i.title + " のステータス"}
      data-status={i.status}
      value={i.status}
      onChange={(e) => mutate("save", { ...i, status: e.currentTarget.value as Status })}
    >
      {options(statuses)}
    </select>
  );
  const addChild = (i: Item) => (
    <button
      aria-label={i.title + " にサブイシューを追加"}
      onClick={() => edit({ kind: "issue", parent_id: i.id })}
    >
      ＋
    </button>
  );
  const card = (i: Item) => (
    <article class={styles.row}>
      <button class={styles.title} onClick={() => edit(i)}>
        <small>#{i.id}</small> {i.title}
      </button>
      {metadata(i)}
      {status(i)}
      {addChild(i)}
    </article>
  );
  function board() {
    const rows = issues();
    if (mode() === "kanban")
      return (
        <Board
          rows={rows}
          pending={props.workspace.pending}
          openReviews={props.workspace.openReviews}
          edit={edit}
          refresh={refresh}
          onError={handleWriteError}
          metadata={metadata}
        />
      );
    if (!rows.length) return <p>該当するイシューはありません。</p>;
    if (mode() === "list")
      return (
        <IssueTable
          sort={props.workspace.sort()}
          sortBy={props.workspace.sortBy}
          rows={rows}
          edit={edit}
          tags={tags}
          status={status}
          addChild={addChild}
          rowClass={styles.row}
        />
      );
    const keys = [...new Set(rows.map((i) => i.due || "期限なし"))].sort();
    return (
      <div class={styles.schedule}>
        {keys.map((key) => {
          const group = rows.filter((i) => (i.due || "期限なし") === key);
          return (
            <section>
              <h3>
                {key} · {group.length}
              </h3>
              {group.map((i) => card(i))}
            </section>
          );
        })}
      </div>
    );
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
