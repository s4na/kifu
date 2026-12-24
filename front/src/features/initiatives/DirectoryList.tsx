import { DirectoryCells, ProgressCell } from "./DirectoryCells";
import { BoardSwitch } from "../views/BoardSwitch";
import { DirectoryBoard } from "./DirectoryBoard";
import { iconText } from "../../design/icons";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { PersonalTabs } from "../views/PersonalTabs";
import { statusGroups } from "../views/groups";

import { For, createMemo } from "solid-js";
import type { Workspace } from "../../app/workspace";
import { browserURL } from "../../app/route";
import { kinds, statuses, options } from "../../app/items";
import { createDirectorySort, OrderButton, UpdatedAt, UpdatedHeader } from "../issues/ListSort";
import { Action, Check, Icon } from "../../design/ui";
import { LoadMore } from "../issues/LoadMore";
import { createRange } from "../navigation/range";
import styles from "./ProjectList.module.css";

export function DirectoryList(props: { workspace: Workspace; kind: "initiative" | "project" }) {
  const { kind, workspace } = props;
  const model = workspace.personal!;
  const view = model.value;
  const board = view().mode === "kanban";
  const title = kinds[kind];
  const child = kind === "initiative" ? "project" : "issue";
  const path = kind === "initiative" ? "/projects?initiative=none" : "/issues?q=project:none";
  const action = workspace.config().read_only ? "詳細" : "編集";
  const filter = () => view().query;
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
          (!view().unassigned || !row.parent_id) &&
          (!view().status || (row.status || "backlog") === view().status) &&
          (!term ||
            normalize(row.title).includes(term) ||
            normalize(parents().get(row.parent_id ?? 0) ?? "").includes(term)),
      );
  });
  const sorting = createDirectorySort(
    rows,
    (row) => row,
    view().sort,
    (sort) => model.update({ sort }),
  );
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
      <Tabs
        value={view().key}
        onValueChange={(v) => {
          if (v && v !== view().key) model.choose(v);
        }}
      >
        <PersonalTabs model={model} />
        <TabsPanel value={view().key}>
          <div class={styles.tools}>
            <BoardSwitch board={board} change={(mode) => model.change({ mode })} />
            <select
              aria-label="ステータスで絞り込み"
              value={view().status ?? ""}
              onChange={(e) => model.update({ status: e.currentTarget.value })}
            >
              <option value="">全ステータス</option>
              {options(statuses)}
            </select>
            {kind === "project" && (
              <label>
                <Check
                  checked={!!view().unassigned}
                  change={(unassigned) => model.update({ unassigned })}
                />
                目標未設定
              </label>
            )}
            <input
              type="search"
              aria-label={kinds[kind] + "を絞り込む"}
              placeholder={
                kind === "project"
                  ? "プロジェクト名・目標名で絞り込み"
                  : kinds[kind] + "名で絞り込み"
              }
              value={filter()}
              onInput={(e) => model.update({ query: e.currentTarget.value })}
            />

            {!board && <OrderButton sort={sorting.sort()} sortBy={sorting.sortBy} />}
            <a href={browserURL(board ? path + "&mode=kanban" : path)}>
              <Icon name={child} />
              {kinds[kind]}未設定の{kinds[child]}
            </a>
          </div>
          <p role="alert">{workspace.error()}</p>
          {(filter().trim() || view().unassigned || view().status) && !rows().length ? (
            <p>該当する{kinds[kind]}はありません。</p>
          ) : board ? (
            <DirectoryBoard workspace={workspace} rows={rows()} />
          ) : !rows().length ? (
            <p>{title}はまだありません。</p>
          ) : (
            <>
              <div class={styles.scroll}>
                {statusGroups(range.visible(), !!view().grouped).map((group) => (
                  <>
                    {group.title && <h3>{group.title}</h3>}
                    <table class={styles.projects} aria-label={title}>
                      <thead>
                        <tr>
                          <th scope="col">{kinds[kind]}</th>
                          <th scope="col">イシュー進捗</th>
                          <th scope="col">ステータス</th>
                          {view().details !== false && <th scope="col">予定期間</th>}
                          <UpdatedHeader sort={sorting.sort()} sortBy={sorting.sortBy} />
                          <th scope="col" aria-label={action}></th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={group.rows}>
                          {(row) => (
                            <tr>
                              <th scope="row">
                                <a href={browserURL("/" + kind + "s/" + row.id)}>
                                  <Icon name={kind} />
                                  {iconText(row.title)}
                                </a>
                                {kind === "project" &&
                                row.parent_id &&
                                parents().has(row.parent_id) ? (
                                  <div class={styles.parent}>
                                    {iconText(parents().get(row.parent_id)!)}
                                  </div>
                                ) : null}
                              </th>
                              <ProgressCell
                                title={row.title}
                                counts={workspace.directoryProgress().get(row.id)}
                              />
                              <DirectoryCells
                                hidePlan={view().details === false}
                                item={row}
                                workspace={workspace}
                              />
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
                  </>
                ))}
              </div>
              <LoadMore paging={range.paging} column="" />
            </>
          )}
        </TabsPanel>
      </Tabs>
    </main>
  );
}
