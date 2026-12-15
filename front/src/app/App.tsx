import ui from "../design/components.module.css";
import styles from "./App.module.css";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { render } from "@solidjs/web";
import { Icon } from "../design/ui";
import { createWorkspace } from "./workspace";
import { Sidebar } from "../features/navigation/Sidebar";
import { EditorDialog } from "../features/editor/Editor";

import { ViewBar } from "../features/views/ViewBar";
import { IssuePanel } from "../features/issues/IssuePanel";
const bar = `${ui.bar} ${styles.bar}`;
function App() {
  const workspace = createWorkspace();
  const { issues, edit, active, query, tab, switchTab, views } = workspace;
  return (
    <div class={styles.app}>
      <Sidebar workspace={workspace} />
      <main>
        <div class={bar}>
          <h2>
            イシュー <small>{issues().length}</small>
          </h2>
          <button
            class={ui.primary}
            onClick={() =>
              edit({
                kind: "issue",
                parent_id: active("project").find((p) => query() === "under:" + p.id)?.id || 0,
              })
            }
          >
            <Icon name="plus" /> イシューを追加
          </button>
        </div>
        <Tabs value={tab()} onValueChange={(v) => v && switchTab(v)}>
          <ViewBar workspace={workspace} />
          <TabsPanel value="base">
            <IssuePanel workspace={workspace} />
          </TabsPanel>
          {views().map((v) => (
            <TabsPanel value={String(v.id)}>
              <IssuePanel workspace={workspace} />
            </TabsPanel>
          ))}
        </Tabs>
      </main>
      <EditorDialog workspace={workspace} />
    </div>
  );
}
render(() => <App />, document.getElementById("app")!);
