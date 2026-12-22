import { DirectoryCells } from "./DirectoryCells";
import { BoardSwitch } from "../views/BoardSwitch";
import { DirectoryBoard } from "./DirectoryBoard";
import { iconText } from "../../design/icons";
import { For, createMemo, createSignal } from "solid-js";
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
  const action = workspace.config().read_only ? "詳細" : "編集";
  const [filter, setFilter] = createSignal("");
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase();
  const parents = createMemo(
    () => new Map(workspace.active("initiative").map((row) => [row.id, row.title])),
  );
  const rows = createMemo(() => {
    const term = normalize(filter().trim());
    return workspace
      .active(kind)
      .filter(
        (row) =>
          (!unassigned || !row.parent_id) &&
          (!term ||
            normalize(row.title).includes(term) ||
            normalize(parents().get(row.parent_id ?? 0) ?? "").includes(term)),
      );
  });
  const sorting = createDirectorySort(rows, (row) => row);
  const range = createRange(sorting.rows, 40);
  return (
    <main data-mode="directory">
      <header class={styles.heading}>
        <h2>{title}</h2>
        {!workspace.config().read_only && (
          <Action
            variant="primary"
            icon="plus"
            aria-label={kinds[kind] + "を追加"}
            onClick={() => workspace.edit({ kind })}
          >
            追加
          </Action>
        )}
      </header>
      <div class={styles.tools}>
        <input
          type="search"
          aria-label={kinds[kind] + "を絞り込む"}
          placeholder={
            kind === "project" && !unassigned
              ? "プロジェクト名・目標名で絞り込み"
              : kinds[kind] + "名で絞り込み"
          }
          onInput={(e) => setFilter(e.currentTarget.value)}
        />
        <BoardSwitch board={board} />
        {!board && <OrderButton sort={sorting.sort()} sortBy={sorting.sortBy} />}
        {!unassigned && (
          <a href={browserURL(board ? path + "&mode=kanban" : path)}>
            <Icon name={child} />
            {kinds[kind]}未設定の{kinds[child]}
          </a>
        )}
      </div>
      <p role="alert">{workspace.error()}</p>
      {filter().trim() && !rows().length ? (
        <p>該当する{kinds[kind]}はありません。</p>
      ) : board ? (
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
                  <th scope="col">ステータス</th>
                  <th scope="col">予定期間</th>
                  <UpdatedHeader sort={sorting.sort()} sortBy={sorting.sortBy} />
                  <th scope="col" aria-label={action}></th>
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
                        {kind === "project" && row.parent_id && parents().has(row.parent_id) ? (
                          <div class={styles.parent}>{iconText(parents().get(row.parent_id)!)}</div>
                        ) : null}
                      </th>
                      <DirectoryCells item={row} workspace={workspace} />
                      <UpdatedAt item={row} />
                      <td>
                        <Action
                          aria-label={row.title + " の" + action}
                          onClick={() => workspace.edit(row)}
                        >
                          {action}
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
