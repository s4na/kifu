import { DirectoryBoard } from "./DirectoryBoard";
import { iconText } from "../../design/icons";
import { createOrderActions } from "../../app/order";
import { browserURL } from "../../app/route";
import { PlannedDates } from "../sprints/PlannedDates";
import { createDirectorySort, OrderButton, UpdatedAt, UpdatedHeader } from "../issues/ListSort";
import { Action, Icon } from "../../design/ui";
import type { Workspace } from "../../app/workspace";
import styles from "./ProjectList.module.css";

export function ProjectList(props: { workspace: Workspace }) {
  const { projects, edit, error } = props.workspace;
  const sorting = createDirectorySort(projects, (row) => row.project);
  const order = createOrderActions(
    () => projects().map((row) => row.project),
    props.workspace,
    props.workspace.orderScope,
  );
  const canOrder = () =>
    !sorting.sort() && !props.workspace.config().read_only && projects().length > 1;
  const board = props.workspace.mode() === "kanban";
  const action = props.workspace.config().read_only ? "詳細" : "編集";
  return (
    <>
      <PlannedDates
        item={props.workspace
          .active("initiative")
          .find((row) => row.id === props.workspace.initiativeId())}
      />
      {!board && <OrderButton sort={sorting.sort()} sortBy={sorting.sortBy} />}
      <p role="alert">{error()}</p>
      {board ? (
        <DirectoryBoard workspace={props.workspace} rows={projects().map((row) => row.project)} />
      ) : projects().length === 0 ? (
        <p>この目標にはまだプロジェクトがありません。</p>
      ) : (
        <div class={styles.scroll} role="region" tabindex={0} aria-label="プロジェクト一覧">
          <table class={styles.projects} aria-label="プロジェクトの進捗">
            <thead>
              <tr>
                <th scope="col">プロジェクト</th>
                <th scope="col">開始予定日</th>
                <th scope="col">終了予定日</th>
                <UpdatedHeader sort={sorting.sort()} sortBy={sorting.sortBy} />
                <th scope="col">進捗</th>
                <th scope="col" aria-label={action}></th>
              </tr>
            </thead>
            <tbody>
              {sorting.rows().map(({ project, done, total }) => (
                <tr {...(canOrder() ? order.drag(project) : {})}>
                  <th scope="row">
                    {canOrder() && order.buttons(project)}
                    <a
                      draggable={canOrder() ? "false" : undefined}
                      href={browserURL("/projects/" + project.id)}
                    >
                      <Icon name="project" />
                      {iconText(project.title)}
                    </a>
                  </th>
                  <td>
                    {project.planned_start && (
                      <time datetime={project.planned_start}>{project.planned_start}</time>
                    )}
                  </td>
                  <td>
                    {project.planned_end && (
                      <time datetime={project.planned_end}>{project.planned_end}</time>
                    )}
                  </td>
                  <UpdatedAt item={project} />
                  <td>
                    {total ? (
                      <div class={styles.progress}>
                        <progress aria-label={project.title + " の進捗"} value={done} max={total} />
                        <span>
                          {done} / {total}
                        </span>
                      </div>
                    ) : (
                      <small>未登録</small>
                    )}
                  </td>
                  <td>
                    <Action aria-label={project.title + " " + action} onClick={() => edit(project)}>
                      …
                    </Action>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
