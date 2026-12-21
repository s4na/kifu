import { currentURL, pagesDemo } from "./route";
import { Profiles } from "../features/people/Profile";
import { createMemo, createSignal, lazy, onCleanup } from "solid-js";
import { monitorVoice } from "../features/voice/availability";
import { Search } from "../features/search/Search";
import { Voice } from "../features/voice/Voice";
import { command } from "../features/voice/commands";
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
import { AsyncContent } from "./AsyncContent";
import { leave, type Page } from "./pages";
import { EditorDialog } from "../features/editor/EditorDialog";

import { Dashboard } from "../features/dashboard/Dashboard";
import { ViewBar } from "../features/views/ViewBar";
import { IssuePanel } from "../features/issues/IssuePanel";

const Chat = lazy(() => import("../features/chat/Chat"), { export: "Chat" });
const Activity = lazy(() => import("../features/activity/Activity"), { export: "Activity" });
const Work = lazy(() => import("../features/work/Work"), { export: "Work" });
const People = lazy(() => import("../features/people/People"), { export: "People" });
const Calendars = lazy(() => import("../features/calendar/Calendars"), { export: "Calendars" });
const Settings = lazy(() => import("../features/sprints/Settings"), { export: "Settings" });
const Reviews = lazy(() => import("../features/reviews/Reviews"), { export: "Reviews" });
const Detail = lazy(() => import("../features/editor/Editor"), { export: "Detail" });
const DirectoryList = lazy(() => import("../features/initiatives/DirectoryList"), {
  export: "DirectoryList",
});
const ProjectList = lazy(() => import("../features/initiatives/ProjectList"), {
  export: "ProjectList",
});

const bar = `${ui.bar} ${styles.bar}`;
function App(props: { page: Page; action?: string }) {
  const page = props.page;
  const inbox = page.screen === "reviews";
  const activity = page.screen === "activity";
  const workspace = createWorkspace(page);
  const profiles = createMemo(
    () => new Map(workspace.config().directory?.users.map((u) => [u.id, u])),
  );
  handlePageLinks(() => workspace.setNav(false));
  const [searchOpen, setSearchOpen] = createSignal(props.action === "search");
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
  const add = () =>
    initiativeId()
      ? edit({ kind: "project", parent_id: initiativeId() })
      : edit({
          kind: "issue",
          parent_id: active("project").find((p) => query() === "under:" + p.id)?.id || 0,
        });
  const AddItem = () =>
    !page.config.read_only && (
      <div class={ui.bar}>
        <Action
          variant="primary"
          aria-label={initiativeId() ? "プロジェクトを追加" : "イシューを追加"}
          onClick={add}
        >
          <Icon name="plus" />
          <span>
            <span class={styles.subject}>{initiativeId() ? "プロジェクト" : "イシュー"}を</span>
            追加
          </span>
        </Action>
      </div>
    );
  const initial = props.action;
  if (initial === "add" && !page.config.read_only) {
    start(add);
  } else if (initial === "more") {
    start(() => void workspace.paging.more(""));
  } else if (Number(initial) > 0) {
    const row = page.items.find((item) => item.id === Number(initial));
    if (row) start(() => edit(row));
  }
  return (
    <Profiles value={profiles}>
      <div class={styles.app}>
        <Sidebar workspace={workspace} openSearch={openSearch} />
        <Notifications workspace={workspace} />
        {(page.screen === "list" ||
          page.screen === "initiatives" ||
          page.screen === "projects" ||
          workspace.dashboard ||
          activity ||
          page.screen === "settings") && <Floating />}
        {(page.screen === "search" || searchOpen()) && (
          <Search workspace={workspace} bind={start} close={closeSearch} floating={Floating} />
        )}
        <AsyncContent>
          {(page.screen === "initiatives" || page.screen === "projects") && (
            <DirectoryList
              workspace={workspace}
              kind={page.screen === "initiatives" ? "initiative" : "project"}
            />
          )}
          {page.screen === "work" && <Work config={page.config} />}
          {page.screen === "chat" &&
            (page.config.browser_dictation || page.config.read_only || pagesDemo ? (
              <main>チャットは Mac 版の編集可能な画面で使えます。</main>
            ) : (
              <Chat config={page.config} changed={workspace.refreshReviews} />
            ))}
          {activity && <Activity readOnly={page.config.read_only} changed={reload} />}
          {inbox && (
            <main class={reviews.page} data-mode="reviews">
              <Reviews
                workspace={workspace}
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
          {page.screen === "calendars" && <Calendars readOnly={!!page.config.read_only} />}
          {page.screen === "members" && page.config.directory && <People workspace={workspace} />}
          {page.screen === "settings" && (
            <Settings readOnly={!!page.config.read_only} directory={!!page.config.directory} />
          )}
          {page.screen === "editor" && page.editor && (
            <Detail workspace={workspace} item={page.editor} />
          )}
        </AsyncContent>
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
                      <AsyncContent>
                        <ProjectList workspace={workspace} />
                      </AsyncContent>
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
          closeInHeader
          bind={workspace.bindReviews}
          class={reviews.dialog}
          onClose={workspace.reviewsClosed}
          aria-label="確認事項"
        >
          {workspace.reviewScope() !== undefined && (
            <AsyncContent close={workspace.closeReviews}>
              <Reviews
                workspace={workspace}
                config={workspace.config()}
                titles={workspace.issueTitles()}
                platforms={workspace.config().review_platforms ?? []}
                issueId={workspace.reviewScope()!}
                history={workspace.reviewHistory()}
                selected={workspace.reviewId()}
                close={workspace.closeReviews}
              />
            </AsyncContent>
          )}
        </Dialog>
      </div>
    </Profiles>
  );
}
export function mount(
  page: Page = JSON.parse(document.getElementById("page")!.textContent!),
  action?: string,
) {
  if (!page.config.read_only && page.screen !== "chat")
    monitorVoice(!!page.config.browser_dictation);
  return renderPage(page, action);
}
export function renderPage(page: Page, action?: string) {
  const root = document.getElementById("app")!;
  root.replaceChildren();
  return render(() => <App page={page} action={action} />, root);
}
