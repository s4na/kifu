import { BoardSwitch } from "../views/BoardSwitch";
import { DirectoryBoard } from "./DirectoryBoard";
import { iconText } from "../../design/icons";
import { For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import { browserURL, currentURL } from "../../app/route";
import { kinds } from "../../app/items";
import { createDirectorySort, OrderButton, UpdatedAt, UpdatedHeader } from "../issues/ListSort";
import { Action, Icon } from "../../design/ui";
import { LoadMore } from "../issues/LoadMore";
import { createRange } from "../navigation/range";
import styles from "./ProjectList.module.css";

export function DirectoryList(props: { workspace: Workspace; kind: "initiative" | "project" }) {
  const { kind, workspace } = props;
  const board = currentURL().searchParams.get("mode") === "kanban";
  const unassigned = kind === "project" && currentURL().searchParams.get("initiative") === "none";
  const title = unassigned ? "目標に属さないプロジェクト" : kinds[kind] + "一覧";
  const child = kind === "initiative" ? "project" : "issue";
  const path = kind === "initiative" ? "/projects?initiative=none" : "/issues?q=project:none";
  const rows = () =>
    unassigned ? workspace.active(kind).filter((row) => !row.parent_id) : workspace.active(kind);
  const sorting = createDirectorySort(rows, (row) => row);
  const range = createRange(sorting.rows, 40);
  return (
    <main>
      <h2>{title}</h2>
      <div class={styles.tools}>
        {!unassigned && (
          <a href={browserURL(board ? path + "&mode=kanban" : path)}>
            <Icon name={child} />
            未登録（{kinds[kind]}に属さない{kinds[child]}）
          </a>
        )}
        <BoardSwitch board={board} />
        {!board && <OrderButton sort={sorting.sort()} sortBy={sorting.sortBy} />}
      </div>
      <p role="alert">{workspace.error()}</p>
      {board ? (
        <DirectoryBoard workspace={workspace} rows={rows()} />
      ) : !rows().length ? (
        <p>{unassigned ? title : kinds[kind]}はまだありません。</p>
      ) : (
        <>
          <div class={styles.scroll}>
            <table class={styles.projects} aria-label={title}>
              <thead>
                <tr>
                  <th scope="col">{kinds[kind]}</th>
                  <th scope="col">開始予定日</th>
                  <th scope="col">終了予定日</th>
                  <UpdatedHeader sort={sorting.sort()} sortBy={sorting.sortBy} />
                  <th scope="col">詳細</th>
                </tr>
              </thead>
              <tbody>
                <For each={range.visible()}>
                  {(row) => (
                    <tr>
                      <th scope="row">
                        <a href={browserURL("/" + kind + "s/" + row.id)}>
                          <Icon name={kind} />
                          {iconText(row.title)}
                        </a>
                      </th>
                      <td>{row.planned_start}</td>
                      <td>{row.planned_end}</td>
                      <UpdatedAt item={row} />
                      <td>
                        <Action
                          aria-label={row.title + " の詳細"}
                          onClick={() => workspace.edit(row)}
                        >
                          …
                        </Action>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
          <LoadMore paging={range.paging} column="" />
        </>
      )}
    </main>
  );
}
