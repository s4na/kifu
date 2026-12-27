import { statusGroups } from "../views/groups";
import { iconText } from "../../design/icons";
import { createOrderActions } from "../../app/order";
import { AsyncContent } from "../../app/AsyncContent";
import { createSignal, lazy } from "solid-js";
import { recurrenceLabel } from "../calendar/rule";
import { Menu, MenuTrigger, MenuContent, MenuItem } from "@ui-sdk/solid/menu";
import { showStatus } from "./motion";
import { update } from "../../api/client";
import { LoadMore } from "./LoadMore";
import { StatusPicker } from "./StatusPicker";
import { Profile } from "../people/Profile";
import { Action, Tag } from "../../design/ui";
import { OrderButton } from "./ListSort";
import { IssueTable } from "./IssueTable";
import type { Item } from "../../generated/bindings";
import { kinds } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import styles from "./IssuePanel.module.css";

const Board = lazy(() => import("./Board"), { export: "Board" });
const Schedule = lazy(() => import("./Schedule"), { export: "Schedule" });
const Gantt = lazy(() => import("./Gantt"), { export: "Gantt" });

export function IssuePanel(props: {
  workspace: Partial<Pick<Workspace, "personal">> &
    Pick<
      Workspace,
      | "orderScope"
      | "reorder"
      | "reordering"
      | "config"
      | "select"
      | "showDetails"
      | "mode"
      | "edit"
      | "pending"
      | "openReviews"
      | "paging"
      | "sort"
      | "sortBy"
      | "issues"
      | "refresh"
      | "handleWriteError"
      | "query"
      | "all"
      | "error"
    >;
}) {
  const { select, mode, edit, issues, refresh, handleWriteError, query, all, error } =
    props.workspace;
  const readOnly = props.workspace.config().read_only;
  const [ordering, setOrdering] = createSignal(false);
  const canOrder = () =>
    !readOnly &&
    !props.workspace.personal?.value().grouped &&
    !props.workspace.sort() &&
    issues().length > 1 &&
    !issues().some((i) => i.archived_at);
  const order = createOrderActions(issues, props.workspace, props.workspace.orderScope);
  const tags = (i: Item) =>
    i.tags?.map((tag) => <Tag name={tag} onClick={() => select(tag, "tag:" + tag, mode())} />);
  const metadata = (i: Item, className: string) => (
    <div class={className}>
      {props.workspace.showDetails() && tags(i)}
      {!!i.assignments?.length && (
        <div class={styles.assignees}>
          {i.assignments.map((a) => (
            <span>
              <Profile id={a.user} />
              {props.workspace.showDetails() && (
                <small>{i.effort?.find((r) => r.user === a.user)?.actual_hours ?? 0}h</small>
              )}
            </span>
          ))}
        </div>
      )}
      {i.resume_date && (
        <small>
          再開予定 <time datetime={i.resume_date}>{i.resume_date}</time>
        </small>
      )}
      {i.due && (
        <small>
          期限 <time datetime={i.due}>{i.due}</time>
          {i.recurrence && " · " + recurrenceLabel(i.recurrence)}
        </small>
      )}
    </div>
  );
  const status = (i: Item, iconOnly = false) => (
    <StatusPicker
      issueId={i.id}
      readOnly={readOnly}
      iconOnly={iconOnly}
      label={i.title + " のステータス"}
      value={i.status ?? "backlog"}
      change={(status) =>
        update({ id: i.id, version: i.version, status })
          .then(() => refresh())
          .then(() => showStatus(i.id, status))
          .catch(handleWriteError)
      }
    />
  );
  const addChild = (i: Item) => (
    <Action
      aria-label={i.title + " にサブイシューを追加"}
      onClick={() => edit({ kind: "issue", parent_id: i.id })}
    >
      ＋
    </Action>
  );
  const card = (i: Item) => (
    <article class={styles.row} data-status={i.status}>
      {status(i, true)}
      <div class={styles.summary}>
        <Action class={styles.title} onClick={() => edit(i)}>
          {iconText(i.title)} {i.archive_reason}
        </Action>
        {!!i.effort?.length && (
          <span class={styles.people}>
            {i.effort.map((a, idx) => (
              <>
                {idx > 0 && "・"}
                <Profile id={a.user} />
              </>
            ))}
          </span>
        )}
      </div>
      <Menu>
        <MenuTrigger class={styles.actions} aria-label={i.title + " の操作"}>
          …
        </MenuTrigger>
        <MenuContent class={styles.menu} align="end">
          <MenuItem onSelect={() => edit(i)}>
            #{i.id} {readOnly ? "の詳細" : "を編集"}
          </MenuItem>
          {!readOnly && (
            <MenuItem onSelect={() => edit({ kind: "issue", parent_id: i.id })}>
              サブイシューを追加
            </MenuItem>
          )}
          {i.tags?.map((tag) => (
            <MenuItem onSelect={() => select(tag, "tag:" + tag, mode())}>
              「{tag}」で絞り込む
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </article>
  );
  function board() {
    if (mode() === "gantt") return <Gantt rows={issues()} edit={edit} />;

    if (mode() === "kanban")
      return (
        <Board
          readOnly={readOnly}
          rows={issues()}
          paging={props.workspace.paging}
          pending={props.workspace.pending}
          openReviews={props.workspace.openReviews}
          edit={edit}
          refresh={refresh}
          onError={handleWriteError}
          metadata={metadata}
        />
      );

    if (mode() === "list")
      return (
        <>
          <OrderButton
            sort={props.workspace.sort()}
            sortBy={(column) => {
              setOrdering(false);
              return props.workspace.sortBy(column);
            }}
          />
          {canOrder() && (
            <Action
              aria-pressed={ordering() ? "true" : "false"}
              onClick={() => setOrdering(!ordering())}
            >
              {ordering() ? "並べ替えを完了" : "並べ替え"}
            </Action>
          )}
          {issues().length === 0 ? (
            <p>該当するイシューはありません。</p>
          ) : (
            statusGroups(issues(), !!props.workspace.personal?.value().grouped).map((group) => (
              <>
                {group.title && <h3>{group.title}</h3>}
                <IssueTable
                  showDetails={props.workspace.showDetails()}
                  sort={props.workspace.sort()}
                  order={canOrder() ? order : undefined}
                  showOrderButtons={ordering()}
                  sortBy={(column) => {
                    setOrdering(false);
                    return props.workspace.sortBy(column);
                  }}
                  rows={group.rows}
                  edit={edit}
                  tags={tags}
                  status={status}
                  addChild={readOnly ? undefined : addChild}
                  rowClass={styles.row}
                />
              </>
            ))
          )}
          <LoadMore paging={props.workspace.paging} column="" />
        </>
      );
    return <Schedule rows={issues()} card={card} />;
  }
  return (
    <>
      <p role="alert">{error()}</p>
      {mode() !== "schedule" &&
        query() === "archived:true" &&
        all()
          .filter((i) => i.archived_at && i.kind !== "issue")
          .map((i) => (
            <Action class={styles.archived} onClick={() => edit(i)}>
              <small>{kinds[i.kind]}</small>
              <span>
                {iconText(i.title)} {i.archive_reason}
              </span>
            </Action>
          ))}
      <AsyncContent>{board()}</AsyncContent>
    </>
  );
}
