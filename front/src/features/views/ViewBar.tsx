import ui from "../../design/components.module.css";
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from "@ui-sdk/solid/popover";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/solid/segmented-control";
import { QueryField } from "../selection/QueryField";
import { Action, Icon, ViewTabs } from "../../design/ui";
import { createSignal } from "solid-js";
import { modes } from "../../app/items";
import type { Mode } from "../../generated/bindings";
import type { Workspace } from "../../app/workspace";
import styles from "./ViewBar.module.css";
export function ViewBar(props: {
  workspace: Pick<
    Workspace,
    | "initiativeId"
    | "mode"
    | "setMode"
    | "tab"
    | "base"
    | "views"
    | "query"
    | "setQuery"
    | "edit"
    | "currentView"
  >;
}) {
  const { mode, setMode, tab, base, views, query, setQuery, edit, currentView } = props.workspace;
  const [filterOpen, setFilterOpen] = createSignal(false),
    [settingsOpen, setSettingsOpen] = createSignal(false);
  return (
    <div class={styles.viewBar}>
      <ViewTabs
        selected={tab()}
        mode={mode()}
        items={[{ ...base(), key: "base" }, ...views().map((v) => ({ ...v, key: String(v.id) }))]}
      />
      {!props.workspace.initiativeId() && (
        <>
          <Action
            icon="plus"
            label="ビューを保存"
            onClick={() => edit({ kind: "view", mode: mode(), query: query() })}
          />
          <div class={styles.tools}>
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
                  <QueryField initial={query()} field="filter-scope" />
                  <small>status:todo　tag:UI　under:1</small>
                  <div class={ui.bar}>
                    <Action
                      onClick={() => {
                        setQuery("");
                        setFilterOpen(false);
                      }}
                    >
                      クリア
                    </Action>
                    <button class={ui.primary}>適用</button>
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
                {currentView() && (
                  <Action
                    onClick={() => {
                      setSettingsOpen(false);
                      edit({ ...currentView()!, mode: mode(), query: query() });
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
  );
}
