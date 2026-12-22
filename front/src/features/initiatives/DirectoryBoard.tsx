import type { Workspace } from "../../app/workspace";
import type { Item } from "../../generated/bindings";
import { browserURL } from "../../app/route";
import styles from "./ProjectList.module.css";
import { Icon } from "../../design/ui";
import { Board } from "../issues/Board";

export function DirectoryBoard(props: { workspace: Workspace; rows: Item[] }) {
  const ws = props.workspace;
  return (
    <Board
      rows={props.rows}
      readOnly={ws.config().read_only}
      edit={ws.edit}
      refresh={ws.refresh}
      onError={ws.handleWriteError}
      metadata={(row, className) => (
        <div class={className}>
          <a
            class={styles.childBoard}
            draggable="false"
            href={browserURL("/" + row.kind + "s/" + row.id + "?mode=kanban")}
          >
            <Icon name={row.kind === "initiative" ? "project" : "issue"} />
            {row.kind === "initiative" ? "プロジェクト" : "イシュー"}
          </a>
          {ws.personal?.value().details !== false && row.planned_end && (
            <small>終了予定 {row.planned_end}</small>
          )}
        </div>
      )}
    />
  );
}
