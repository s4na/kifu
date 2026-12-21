import { lazy } from "solid-js";
import { AsyncContent } from "../../app/AsyncContent";
import { confirmLeave } from "../../app/navigation";
import type { Workspace } from "../../app/workspace";
import { Dialog } from "../../design/ui";
import styles from "./Editor.module.css";

const Editor = lazy(() => import("./Editor"), { export: "Editor" });

export function EditorDialog(props: { workspace: Workspace }) {
  const { draft, editorClosed, bindEditor } = props.workspace;
  let discard: () => void = () => {};
  let hasChanges = () => false;
  let saving = () => false;
  async function dismissEditor() {
    if (saving()) return;
    if (hasChanges() && !(await confirmLeave("破棄して閉じる"))) return;
    discard();
    props.workspace.closeEditor();
  }
  return (
    <Dialog
      onDismiss={dismissEditor}
      bind={bindEditor}
      class={styles.editor}
      aria-label={props.workspace.config().read_only ? "項目の詳細" : "項目を編集"}
      onClose={() => {
        discard = () => {};
        hasChanges = () => false;
        saving = () => false;
        editorClosed();
      }}
    >
      {draft() && (
        <AsyncContent>
          <Editor
            dismiss={dismissEditor}
            bindChanges={(check, clear, busy) => {
              saving = busy;
              discard = clear;
              hasChanges = check;
            }}
            item={draft()!}
            workspace={props.workspace}
          />
        </AsyncContent>
      )}
    </Dialog>
  );
}
