import { monitorVoice } from "../features/voice/availability";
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
import { takeTransfer, type Transfer } from "../features/editor/transfer";
import { withReturn, type Page } from "./pages";
import { EditorDialog, Detail } from "../features/editor/Editor";

import { ProjectList } from "../features/initiatives/ProjectList";
import { ViewBar } from "../features/views/ViewBar";
import { IssuePanel } from "../features/issues/IssuePanel";
const bar = `${ui.bar} ${styles.bar}`;
function App(props: { page: Page; transfer?: Transfer }) {
  const page = props.page;
  const list = page.screen !== "editor" && page.screen !== "reviews";
  const workspace = createWorkspace(page);
  const start = (open: () => void) => queueMicrotask(open);
  if (page.screen === "reviews")
    start(() =>
      workspace.openReviews(
        Number(new URLSearchParams(location.search).get("issue")) || 0,
        location.pathname === "/reviews/history",
        page.reviewId,
      ),
    );
  if (page.screen === "list")
    window.addEventListener("keydown", (e) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        location.assign(withReturn("/search"));
      }
    });
  function reload() {
    workspace.refresh();
    workspace.refreshReviews();
  }
  const Floating = () => (
    <Voice
      label="音声で操作"
      command={(call) => command(workspace, call)}
      changed={reload}
      onConflict={reload}
    />
  );
  const { initiativeId, projects, issues, edit, active, query, tab, switchTab, views } = workspace;
  return (
    <div class={styles.app} data-screen={list ? "list" : page.screen}>
      {page.screen === "list" && <Floating />}
      {page.screen === "activity" && (
        <Activity
          changed={reload}
          bind={start}
          floating={Floating}
          review={(item, id) => workspace.openReviews(item, false, id)}
        />
      )}
      {page.screen === "search" && (
        <Search workspace={workspace} bind={start} floating={Floating} />
      )}
      {page.screen === "settings" && <Settings bind={start} floating={Floating} />}
      {page.screen === "editor" && page.editor && (
        <Detail workspace={workspace} item={page.editor} transfer={props.transfer} />
      )}
      {list && (
        <>
          <Sidebar workspace={workspace} />
          <main>
            <div class={bar}>
              <h2>
                {initiativeId() ? "プロジェクト" : "イシュー"}{" "}
                <small>{initiativeId() ? projects().length : issues().length}</small>
              </h2>
              <div class={ui.bar}>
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
                    <span class={styles.subject}>
                      {initiativeId() ? "プロジェクト" : "イシュー"}を
                    </span>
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
        </>
      )}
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
async function mount() {
  monitorVoice();

  const page: Page = JSON.parse(document.getElementById("page")!.textContent!);
  const transfer = page.editor ? await takeTransfer(page.editor) : undefined;
  const root = document.getElementById("app")!;
  root.replaceChildren();
  render(() => <App page={page} transfer={transfer} />, root);
}
void mount();
