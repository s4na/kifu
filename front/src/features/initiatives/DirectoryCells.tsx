import type { Item } from "../../generated/bindings";
import type { Workspace } from "../../app/workspace";
import { api, unwrap } from "../../api/client";
import { StatusPicker } from "../issues/StatusPicker";
import { PlannedDates } from "../sprints/PlannedDates";
import styles from "./ProjectList.module.css";

export function DirectoryCells(props: { hidePlan?: boolean; item: Item; workspace: Workspace }) {
  const ws = props.workspace;
  return (
    <>
      <td class={styles.status}>
        <StatusPicker
          label={props.item.title + " のステータス"}
          value={props.item.status || "backlog"}
          readOnly={ws.config().read_only}
          change={(status) => {
            const { id, version } = props.item;
            void api
              .POST("/api/move", { body: { id, version, status } })
              .then(unwrap)
              .then(ws.refresh)
              .catch(ws.handleWriteError);
          }}
        />
      </td>
      {!props.hidePlan && (
        <td class={styles.plan}>
          {props.item.planned_start ? <PlannedDates compact item={props.item} /> : "—"}
        </td>
      )}
    </>
  );
}
