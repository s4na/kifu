import { Activity } from "../features/activity/Activity";
import { Search } from "../features/search/Search";
import { Settings } from "../features/sprints/Settings";
import { Voice } from "../features/voice/Voice";
import { command } from "../features/voice/commands";
import { Reviews } from "../features/reviews/Reviews";
import reviews from "../features/reviews/Reviews.module.css";
import ui from "../design/components.module.css";
import styles from "./App.module.css";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { render } from "@solidjs/web";
import { Icon } from "../design/ui";
import { createWorkspace } from "./workspace";
import { Sidebar } from "../features/navigation/Sidebar";
import { EditorDialog } from "../features/editor/Editor";

import { ProjectList } from "../features/initiatives/ProjectList";
import { ViewBar } from "../features/views/ViewBar";
import { IssuePanel } from "../features/issues/IssuePanel";
const bar = `${ui.bar} ${styles.bar}`;
function App() {
  let openSearch: () => void;
  let openActivity: () => void;
  let openSettings: () => void;
  const workspace = createWorkspace();
  function reload() {
    workspace.refresh();
    workspace.refreshReviews();
  }
  const { initiativeId, projects, issues, edit, active, query, tab, switchTab, views } = workspace;
  return (
    <div class={styles.app}>
      <Activity
        changed={reload}
        bind={(open) => {
          openActivity = open;
        }}
        review={(item, id) => workspace.openReviews(item, false, id)}
      />
      <Search
        workspace={workspace}
        bind={(open) => {
          openSearch = open;
        }}
      />
      <Sidebar
        openSearch={() => openSearch()}
        openActivity={() => {
          workspace.setNav(false);
          openActivity();
        }}
        workspace={workspace}
        openSettings={() => openSettings()}
      />
      <Settings
        bind={(open) => {
          openSettings = open;
        }}
      />
      <main>
        <div class={bar}>
          <h2>
            {initiativeId() ? "プロジェクト" : "イシュー"}{" "}
            <small>{initiativeId() ? projects().length : issues().length}</small>
          </h2>
          <div class={ui.bar}>
            <Voice
              label="音声で操作"
              command={(call) => command(workspace, call)}
              changed={reload}
              onConflict={reload}
            />
            <button
              class={ui.primary}
              aria-label={initiativeId() ? "プロジェクトを追加" : "イシューを追加"}
              onClick={() =>
                initiativeId()
                  ? edit({ kind: "project", parent_id: initiativeId() })
                  : edit({
                      kind: "issue",
                      parent_id:
                        active("project").find((p) => query() === "under:" + p.id)?.id || 0,
                    })
              }
            >
              <Icon name="plus" />
              <span>
                <span class={styles.subject}>{initiativeId() ? "プロジェクト" : "イシュー"}を</span>
                追加
              </span>
            </button>
          </div>
        </div>
        <Tabs value={tab()} onValueChange={(v) => v && switchTab(v)}>
          <ViewBar workspace={workspace} />
          <TabsPanel value="base">
            {initiativeId() ? (
              <ProjectList workspace={workspace} />
            ) : (
              <IssuePanel workspace={workspace} />
            )}
          </TabsPanel>
          {views().map((v) => (
            <TabsPanel value={String(v.id)}>
              <IssuePanel workspace={workspace} />
            </TabsPanel>
          ))}
        </Tabs>
      </main>
      <EditorDialog workspace={workspace} />
      <dialog
        ref={workspace.bindReviews}
        class={reviews.dialog}
        onClose={workspace.reviewsClosed}
        aria-label="確認事項"
      >
        {workspace.reviewScope() !== undefined && (
          <Reviews
            platforms={workspace.config().review_platforms ?? []}
            issues={workspace.all().filter((i) => i.kind === "issue")}
            issueId={workspace.reviewScope()!}
            history={workspace.reviewHistory()}
            selected={workspace.reviewId()}
            close={workspace.closeReviews}
          />
        )}
      </dialog>
    </div>
  );
}
render(() => <App />, document.getElementById("app")!);
