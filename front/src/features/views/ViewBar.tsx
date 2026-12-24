import { PersonalTabs } from "./PersonalTabs";
import ui from "../../design/components.module.css";
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from "@ui-sdk/solid/popover";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/solid/segmented-control";
import { QueryField } from "../selection/QueryField";
import { Check, Action, Icon, ViewTabs } from "../../design/ui";
import { createSignal } from "solid-js";
import { BoardSwitch } from "./BoardSwitch";
import { modes } from "../../app/items";
import type { Mode } from "../../generated/bindings";
import type { Workspace } from "../../app/workspace";
import styles from "./ViewBar.module.css";
export function ViewBar(props: {
  workspace: Pick<
    Workspace,
    | "personal"
    | "initiativeId"
    | "showDetails"
    | "changeDetails"
    | "mode"
    | "setMode"
    | "tab"
    | "base"
    | "serverViews"
    | "query"
    | "setQuery"
    | "edit"
    | "currentView"
    | "currentScopedView"
    | "config"
  >;
}) {
  const {
    mode,
    setMode,
    tab,
    base,
    serverViews: views,
    query,
    setQuery,
    edit,
    currentView,
    currentScopedView,
  } = props.workspace;
  const [filterOpen, setFilterOpen] = createSignal(false),
    [settingsOpen, setSettingsOpen] = createSignal(false);
  const baseTab = () => {
    const section = base();
    const title =
      section.title === "すべてのイシュー" && section.mode === "list" ? modes.list : section.title;
    return { ...section, title, key: "base" };
  };
  const personal = props.workspace.personal;
  function editShared() {
    const scoped = currentScopedView();
    if (scoped)
      edit({
        kind: "view",
        title: scoped.title,
        scopedView: scoped,
        mode: mode(),
        query: query(),
      });
    else edit({ ...currentView()!, mode: mode(), query: query() });
  }
  const share = () => edit({ kind: "view", mode: mode(), query: query() });
  return (
    <>
      {personal && (
        <PersonalTabs
          model={personal}
          shared={views()}
          edit={personal.shared && !props.workspace.config().read_only ? editShared : undefined}
          share={props.workspace.config().read_only ? undefined : share}
        />
      )}
      <div class={personal ? undefined : styles.viewBar}>
        {!personal && (
          <ViewTabs
            group="views"
            user={props.workspace.config().me}
            selected={tab()}
            mode={mode()}
            items={[baseTab(), ...views().map((v) => ({ ...v, key: String(v.id) }))]}
          />
        )}
        {props.workspace.initiativeId() ? (
          <BoardSwitch board={mode() === "kanban"} />
        ) : (
          <>
            {!personal && !props.workspace.config().read_only && (
              <Action
                icon="plus"
                label="ビューを保存"
                onClick={() => edit({ kind: "view", mode: mode(), query: query() })}
              />
            )}
            <div class={personal ? styles.controls : styles.tools}>
              <BoardSwitch board={mode() === "kanban"} change={setMode} />
              <Popover open={filterOpen()} onOpenChange={setFilterOpen}>
                <PopoverTrigger class={styles.tool} title={query() || "絞り込み"}>
                  <Icon name="filter" />
                  絞り込み{query() && <span class={styles.applied} />}
                </PopoverTrigger>
                <PopoverContent data-view-options="" class={ui.popover} align="end">
                  <PopoverTitle>絞り込み</PopoverTitle>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = String(new FormData(e.currentTarget).get("query") || "").trim();
                      setQuery(q);
                      setFilterOpen(false);
                    }}
                  >
                    <QueryField
                      initial={query()}
                      field="filter-scope"
                      config={props.workspace.config()}
                    />
                    <small>
                      status:todo　tag:UI　under:1
                      {props.workspace.config().me && "　assignee:me　memberof:ID"}
                    </small>
                    <div class={ui.bar}>
                      <Action
                        onClick={() => {
                          setQuery("");
                          setFilterOpen(false);
                        }}
                      >
                        クリア
                      </Action>
                      <Action type="submit" variant="primary">
                        適用
                      </Action>
                    </div>
                  </form>
                </PopoverContent>
              </Popover>
              <Popover open={settingsOpen()} onOpenChange={setSettingsOpen}>
                <PopoverTrigger class={styles.tool}>
                  <Icon name="settings" />
                  表示
                </PopoverTrigger>
                <PopoverContent data-view-options="" class={ui.popover} align="end">
                  <PopoverTitle>表示モード</PopoverTitle>
                  <SegmentedControl
                    class={ui.modes}
                    aria-label="表示モード"
                    value={mode()}
                    onValueChange={(v) => {
                      if (v) {
                        setMode(v as Mode);
                        setSettingsOpen(false);
                      }
                    }}
                  >
                    {Object.entries(modes).map(([m, label]) => (
                      <SegmentedControlItem value={m}>
                        <Icon name={m} />
                        {m === "schedule" ? (
                          <span class={styles.release}>
                            リリース
                            <wbr />
                            スケジュール
                          </span>
                        ) : (
                          label
                        )}
                      </SegmentedControlItem>
                    ))}
                  </SegmentedControl>
                  {(mode() === "list" || mode() === "kanban") && (
                    <label class={styles.details}>
                      <Check
                        checked={props.workspace.showDetails()}
                        change={props.workspace.changeDetails}
                      />
                      {mode() === "list" ? "ID・タグ・実績工数を表示" : "タグ・実績工数を表示"}
                    </label>
                  )}
                  {!personal &&
                    !props.workspace.config().read_only &&
                    (currentView() || currentScopedView()) && (
                      <Action
                        onClick={() => {
                          setSettingsOpen(false);
                          editShared();
                        }}
                      >
                        ビューを編集
                      </Action>
                    )}
                </PopoverContent>
              </Popover>
            </div>
          </>
        )}
      </div>
    </>
  );
}
