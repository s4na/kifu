import { lazy } from "solid-js";
import { AsyncContent } from "../../app/AsyncContent";
import type { Workspace } from "../../app/workspace";
import { Dialog } from "../../design/ui";
import styles from "./Editor.module.css";

const Editor = lazy(() => import("./Editor"), { export: "Editor" });

export function EditorDialog(props: { workspace: Workspace }) {
  const { draft, editorClosed, bindEditor } = props.workspace;
  let saving = () => false;
  function dismissEditor() {
    if (saving()) return;
    props.workspace.closeEditor();
  }
  return (
    <Dialog
      onDismiss={dismissEditor}
      bind={bindEditor}
      class={styles.editor}
      aria-label={props.workspace.config().read_only ? "項目の詳細" : "項目を編集"}
      onClose={() => {
        saving = () => false;
        editorClosed();
      }}
    >
      {draft() && (
        <AsyncContent>
          <Editor
            dismiss={dismissEditor}
            bindChanges={(_check, busy) => {
              saving = busy;
            }}
            item={draft()!}
            workspace={props.workspace}
          />
        </AsyncContent>
      )}
    </Dialog>
  );
}
