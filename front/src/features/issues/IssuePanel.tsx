import { Tag } from "../../design/ui";
import { Board } from "./Board";
import { tree } from "./tree";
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
  const metadata = (i: Item, className = styles.metadata) => (
    <div class={className}>
      {i.tags?.map((tag) => (
        <Tag name={tag} onClick={() => select("#" + tag, "tag:" + tag, mode())} />
      ))}
      <small>{i.due}</small>
    </div>
  );
  const card = (i: Item, depth = 0) => (
    <article class={styles.row} style={{ "margin-left": depth * 20 + "px" }}>
      <button class={styles.title} onClick={() => edit(i)}>
        <small>#{i.id}</small> {i.title}
      </button>
      {metadata(i)}
      <select
        aria-label={i.title + " のステータス"}
        data-status={i.status}
        value={i.status}
        onChange={(e) => mutate("save", { ...i, status: e.currentTarget.value as Status })}
      >
        {options(statuses)}
      </select>
      <button
        aria-label={i.title + " にサブイシューを追加"}
        onClick={() => edit({ kind: "issue", parent_id: i.id })}
      >
        ＋
      </button>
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
    if (mode() === "list") return tree(rows).map(({ item, depth }) => card(item, depth));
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
