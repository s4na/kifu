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

export function ProgressCell(props: { title: string; counts?: { done: number; total: number } }) {
  const counts = () => props.counts ?? { done: 0, total: 0 };
  return (
    <td class={styles.completion}>
      {counts().total ? (
        <div class={styles.progress}>
          <span>
            {counts().done} / {counts().total}件
          </span>
          <strong>{Math.floor((counts().done * 100) / counts().total)}%</strong>
          <progress
            aria-label={props.title + " のイシュー完了率"}
            value={counts().done}
            max={counts().total}
          />
        </div>
      ) : (
        <small>未登録</small>
      )}
    </td>
  );
}
