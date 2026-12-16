import { PlannedDates } from "../sprints/PlannedDates";
import { Icon } from "../../design/ui";
import type { Workspace } from "../../app/workspace";
import styles from "./ProjectList.module.css";

export function ProjectList(props: {
  workspace: Pick<Workspace, "active" | "initiativeId" | "projects" | "select" | "edit" | "error">;
}) {
  const { projects, select, edit, error } = props.workspace;
  return (
    <>
      <PlannedDates
        item={props.workspace
          .active("initiative")
          .find((row) => row.id === props.workspace.initiativeId())}
      />
      <p role="alert">{error()}</p>
      {projects().length === 0 ? (
        <p>このイニシアチブにはまだプロジェクトがありません。</p>
      ) : (
        <table class={styles.projects} aria-label="プロジェクトの進捗">
          <thead>
            <tr>
              <th scope="col">プロジェクト</th>
              <th scope="col">進捗</th>
              <th scope="col">完了 / 全体</th>
              <th scope="col" aria-label="編集"></th>
            </tr>
          </thead>
          <tbody>
            {projects().map(({ project, done, total }) => (
              <tr>
                <th scope="row">
                  <button onClick={() => select(project.title, "under:" + project.id)}>
                    <Icon name="project" />
                    {project.title}
                  </button>
                  <PlannedDates item={project} />
                </th>
                <td>
                  {total ? (
                    <div class={styles.progress}>
                      <progress aria-label={project.title + " の進捗"} value={done} max={total} />
                      <span>{Math.floor((done * 100) / total)}%</span>
                    </div>
                  ) : (
                    <small>未登録</small>
                  )}
                </td>
                <td>
                  {done} / {total}
                </td>
                <td>
                  <button aria-label={project.title + " を編集"} onClick={() => edit(project)}>
                    …
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
