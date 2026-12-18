import { currentURL, pagesDemo } from "./route";
import { Profiles } from "../features/people/Profile";
import { createMemo, createSignal, onCleanup } from "solid-js";
import { monitorVoice } from "../features/voice/availability";
import { Work } from "../features/work/Work";
import { Activity } from "../features/activity/Activity";
import { Search } from "../features/search/Search";
import { People } from "../features/people/People";
import { Calendars } from "../features/calendar/Calendars";
import { Settings } from "../features/sprints/Settings";
import { Voice } from "../features/voice/Voice";
import { command } from "../features/voice/commands";
import { Reviews } from "../features/reviews/Reviews";
import reviews from "../features/reviews/Reviews.module.css";
import ui from "../design/components.module.css";
import styles from "./App.module.css";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { render } from "@solidjs/web";
import { Dialog, Action, Icon } from "../design/ui";
import { handlePageLinks } from "./navigation";
import { createWorkspace } from "./workspace";
import { Sidebar } from "../features/navigation/Sidebar";
import { Notifications } from "../features/notifications/Notifications";
import { takeTransfer, type Transfer } from "../features/editor/transfer";
import { leave, type Page } from "./pages";
import { EditorDialog, Detail } from "../features/editor/Editor";

import { Dashboard } from "../features/dashboard/Dashboard";
import { DirectoryList } from "../features/initiatives/DirectoryList";
import { ProjectList } from "../features/initiatives/ProjectList";
import { ViewBar } from "../features/views/ViewBar";
import { IssuePanel } from "../features/issues/IssuePanel";
const bar = `${ui.bar} ${styles.bar}`;
function App(props: { page: Page; transfer?: Transfer }) {
  const page = props.page;
  const inbox = page.screen === "reviews";
  const activity = page.screen === "activity";
  const workspace = createWorkspace(page);
  const profiles = createMemo(
    () => new Map(workspace.config().directory?.users.map((u) => [u.id, u])),
  );
  handlePageLinks(() => workspace.setNav(false));
  const [searchOpen, setSearchOpen] = createSignal(false);
  function openSearch() {
    workspace.setNav(false);
    setSearchOpen(true);
  }
  const closeSearch = () => (page.screen === "search" ? leave() : setSearchOpen(false));
  const start = (open: () => void) => queueMicrotask(open);
  if (page.screen !== "search") {
    const shortcut = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", shortcut);
    onCleanup(() => window.removeEventListener("keydown", shortcut));
  }
  function reload() {
    workspace.refresh();
    workspace.refreshReviews();
  }
  const Floating = () =>
    !page.config.read_only && (
      <Voice
        label={page.config.browser_dictation ? "音声入力" : "音声で操作"}
        command={(call) => command(workspace, call)}
        changed={reload}
        onConflict={reload}
      />
    );
  const { initiativeId, edit, active, query, tab, switchTab, views } = workspace;
  const parent = () =>
    workspace
      .all()
      .find(
        (row) =>
          row.kind + ":" + row.id === page.current.scope &&
          (row.kind === "initiative" || row.kind === "project"),
      );
  const AddItem = () =>
    !page.config.read_only && (
      <div class={ui.bar}>
        <Action
          variant="primary"
          aria-label={initiativeId() ? "プロジェクトを追加" : "イシューを追加"}
          onClick={() =>
            initiativeId()
              ? edit({ kind: "project", parent_id: initiativeId() })
              : edit({
                  kind: "issue",
                  parent_id: active("project").find((p) => query() === "under:" + p.id)?.id || 0,
                })
          }
        >
          <Icon name="plus" />
          <span>
            <span class={styles.subject}>{initiativeId() ? "プロジェクト" : "イシュー"}を</span>
            追加
          </span>
        </Action>
      </div>
    );
  return (
    <Profiles value={profiles}>
      <div class={styles.app}>
        <Sidebar workspace={workspace} openSearch={openSearch} />
        <Notifications workspace={workspace} />
        {(page.screen === "list" ||
          workspace.dashboard ||
          activity ||
          page.screen === "settings") && <Floating />}
        {(page.screen === "initiatives" || page.screen === "projects") && (
          <DirectoryList
            workspace={workspace}
            kind={page.screen === "initiatives" ? "initiative" : "project"}
          />
        )}
        {page.screen === "work" && <Work config={page.config} />}
        {activity && <Activity readOnly={page.config.read_only} changed={reload} />}
        {inbox && (
          <main class={reviews.page}>
            <Reviews
              config={workspace.config()}
              titles={workspace.issueTitles()}
              platforms={workspace.config().review_platforms ?? []}
              issueId={Number(new URLSearchParams(currentURL().search).get("issue")) || 0}
              history={currentURL().pathname === "/reviews/history"}
              selected={page.reviewId}
              changed={workspace.refreshReviews}
            />
          </main>
        )}
        {(page.screen === "search" || searchOpen()) && (
          <Search workspace={workspace} bind={start} close={closeSearch} floating={Floating} />
        )}
        {page.screen === "calendars" && <Calendars readOnly={!!page.config.read_only} />}
        {page.screen === "members" && page.config.directory && <People workspace={workspace} />}
        {page.screen === "settings" && (
          <Settings readOnly={!!page.config.read_only} directory={!!page.config.directory} />
        )}
        {page.screen === "editor" && page.editor && (
          <Detail workspace={workspace} item={page.editor} transfer={props.transfer} />
        )}
        {(page.screen === "list" || workspace.dashboard || page.screen === "search") && (
          <>
            {workspace.dashboard ? (
              <Dashboard workspace={workspace} add={<AddItem />} />
            ) : (
              <main>
                {parent() && (
                  <div class={styles.parent}>
                    <strong>{parent()!.title}</strong>
                    <Action
                      aria-label={parent()!.title + " の詳細"}
                      onClick={() => edit(parent()!)}
                    >
                      詳細
                    </Action>
                  </div>
                )}
                <div class={bar}>
                  <h2>
                    {initiativeId()
                      ? "プロジェクト"
                      : query().split(/\s+/).includes("project:none")
                        ? "プロジェクト未登録のイシュー"
                        : "イシュー"}
                  </h2>
                  <AddItem />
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
            )}
            <EditorDialog workspace={workspace} />
          </>
        )}
        <Dialog
          bind={workspace.bindReviews}
          class={reviews.dialog}
          onClose={workspace.reviewsClosed}
          aria-label="確認事項"
        >
          {workspace.reviewScope() !== undefined && (
            <Reviews
              config={workspace.config()}
              titles={workspace.issueTitles()}
              platforms={workspace.config().review_platforms ?? []}
              issueId={workspace.reviewScope()!}
              history={workspace.reviewHistory()}
              selected={workspace.reviewId()}
              close={workspace.closeReviews}
            />
          )}
        </Dialog>
      </div>
    </Profiles>
  );
}
export async function mount() {
  const page: Page = JSON.parse(document.getElementById("page")!.textContent!);
  if (!page.config.read_only) monitorVoice(!!page.config.browser_dictation);
  const transfer =
    page.editor && !page.config.read_only ? await takeTransfer(page.editor) : undefined;
  return renderPage(page, transfer);
}
export function renderPage(page: Page, transfer?: Transfer) {
  const root = document.getElementById("app")!;
  root.replaceChildren();
  return render(() => <App page={page} transfer={transfer} />, root);
}
if (!pagesDemo) void mount();
