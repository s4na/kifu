import { iconText } from "../../design/icons";
import { Check } from "../../design/ui";
import { browserURL } from "../../app/route";
import { recurrenceLabel } from "../calendar/rule";
import { createEffect, createSignal, Show } from "solid-js";
import type { Item, ItemOption } from "../../generated/bindings";
import { loadItem, lookup } from "../../api/client";
import { statuses, priorities, modes } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import type { Attachments } from "../body/attachments";
import { renderPreview } from "../body/preview";
import body from "../body/Body.module.css";
import { Profile } from "../people/Profile";
import { PlannedDates } from "../sprints/PlannedDates";
import { website } from "./RelatedLinks";
import styles from "./Editor.module.css";

function Parent(props: { id: number; initial?: ItemOption }) {
  const [parent, setParent] = createSignal(props.initial);
  if (!props.initial) {
    void lookup([props.id])
      .then(([row]) => setParent(row))
      .catch(() => {
        // 取得できない場合も親の ID は表示する。
      });
  }
  return (
    <div>
      {parent()?.kind === "project" ? "プロジェクト" : "親"}　
      {parent() && !parent()?.archived_at ? (
        <a href={browserURL("/" + parent()!.kind + "s/" + props.id)}>{iconText(parent()!.title)}</a>
      ) : (
        iconText(parent()?.title ?? "ID " + props.id)
      )}
    </div>
  );
}

export function IssueContext(props: {
  parentId?: number;
  items: Item[];
  parentShownSeparately?: boolean;
}) {
  const [context, setContext] = createSignal<{ project?: Item; initiative?: Item }>({});
  createEffect(
    () => ({ id: props.parentId, items: props.items }),
    ({ id, items }) => {
      const controller = new AbortController();
      const known = new Map(items.map((item) => [item.id, item]));
      const seen = new Set<number>();
      async function resolve() {
        setContext({});
        let project: Item | undefined;
        while (id && !seen.has(id)) {
          seen.add(id);
          const row: Item = known.get(id) ?? (await loadItem(id, controller.signal));
          if (controller.signal.aborted) return;
          if (row.kind === "project") {
            if (!props.parentShownSeparately || row.id !== props.parentId) project = row;
            setContext({ project });
          }
          if (row.kind === "initiative") {
            setContext({ project, initiative: row });
            break;
          }
          id = row.parent_id;
        }
      }
      void resolve().catch(() => {
        // 親の取得に失敗しても、取得済みの所属は残す。
      });
      return () => controller.abort();
    },
  );
  return (
    <Show when={context().project || context().initiative}>
      <div class={styles.info}>
        {context().project && <span>プロジェクト　{iconText(context().project?.title ?? "")}</span>}
        {context().initiative && <span>目標　{iconText(context().initiative?.title ?? "")}</span>}
      </div>
    </Show>
  );
}

export function ItemDetails(props: {
  item: Item;
  workspace: Pick<Workspace, "all" | "issueTitles">;
  attachments: Attachments;
}) {
  const i = props.item;
  return (
    <>
      <h2>{iconText(i.title)}</h2>
      {i.archived_at && <small>アーカイブ済み {i.archive_reason}</small>}
      {i.parent_id && (
        <Parent
          id={i.parent_id}
          initial={props.workspace.all().find((row) => row.id === i.parent_id)}
        />
      )}
      {i.kind === "issue" && (
        <IssueContext parentId={i.parent_id} items={props.workspace.all()} parentShownSeparately />
      )}
      <PlannedDates item={i} />
      {i.kind === "view" && (
        <>
          <div>表示モード　{modes[i.mode ?? "list"]}</div>
          <div>絞り込み　{i.query || "なし"}</div>
        </>
      )}
      {i.kind === "issue" && (
        <>
          <div class={styles.info}>
            <span>{statuses[i.status ?? "backlog"]}</span>
            {i.priority && <span>優先度 {priorities[i.priority]}</span>}
            {i.due && <span>期限 {i.due}</span>}
            {i.recurrence && <span>繰り返し {recurrenceLabel(i.recurrence)}</span>}
            {i.resume_date && <span>再開予定 {i.resume_date}</span>}
            {i.release_date && <span>リリース {i.release_date}</span>}
          </div>
          {!!i.tags?.length && <div>タグ　{i.tags.join("、")}</div>}
          {!!i.effort?.length && (
            <div class={styles.info}>
              担当者と実績工数
              {i.effort.map((row) => (
                <span>
                  <Profile id={row.user} /> {row.actual_hours} 時間
                </span>
              ))}
            </div>
          )}
          {i.related_urls?.map((raw) => (
            <a href={website(raw)?.href} target="_blank" rel="noopener noreferrer">
              {raw}
            </a>
          ))}
          {i.body && (
            <div
              class={body.preview}
              ref={(el) =>
                renderPreview(el, i.body!, props.attachments, props.workspace.issueTitles())
              }
            />
          )}
          {!!i.todos?.length && (
            <div>
              <h3>TODO</h3>
              {i.todos.map((todo) => (
                <div class={styles.todoRow}>
                  <Check label={todo.title} pending checked={todo.done} />
                  {todo.title}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
