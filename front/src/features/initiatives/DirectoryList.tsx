import { For } from "solid-js";
import type { Workspace } from "../../app/workspace";
import { browserURL } from "../../app/route";
import { kinds } from "../../app/items";
import { Action, Icon } from "../../design/ui";
import { LoadMore } from "../issues/LoadMore";
import { createRange } from "../navigation/range";
import styles from "./ProjectList.module.css";

export function DirectoryList(props: { workspace: Workspace; kind: "initiative" | "project" }) {
  const { kind, workspace } = props;
  const rows = () => workspace.active(kind);
  const range = createRange(rows, 40);
  return (
    <main>
      <h2>{kinds[kind]}一覧</h2>
      <p role="alert">{workspace.error()}</p>
      {!rows().length ? (
        <p>{kinds[kind]}はまだありません。</p>
      ) : (
        <>
          <div class={styles.scroll}>
            <table class={styles.projects} aria-label={kinds[kind] + "一覧"}>
              <thead>
                <tr>
                  <th scope="col">{kinds[kind]}</th>
                  <th scope="col">開始予定日</th>
                  <th scope="col">終了予定日</th>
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
                          {row.title}
                        </a>
                      </th>
                      <td>{row.planned_start}</td>
                      <td>{row.planned_end}</td>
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
