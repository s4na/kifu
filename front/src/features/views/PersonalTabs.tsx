import { createSignal } from "solid-js";
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from "@ui-sdk/solid/popover";
import { Action, Check, Icon, ViewTabs } from "../../design/ui";
import ui from "../../design/components.module.css";
import styles from "./ViewBar.module.css";
import type { Personal } from "./personal";

export function PersonalTabs(props: {
  model: Personal;
  shared?: { id: string | number; title: string; mode?: string }[];
  share?: () => void;
  edit?: () => void;
}) {
  const model = props.model;
  const view = model.value;
  const [open, setOpen] = createSignal(false);
  const [adding, setAdding] = createSignal(false);
  const [first, setFirst] = createSignal(model.first);
  const items = () => [
    ...model.tabs.map((t) => (t.key === view().key ? view() : t)),
    ...(props.shared ?? []).map((v) => ({ ...v, key: String(v.id) })),
  ];
  function nameForm(add: boolean) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          if (!name) return;
          if (add) model.copy(name, false);
          else if (model.update({ title: name })) setOpen(false);
        }}
      >
        <label>
          ビュー名
          <input name="name" required value={add ? "" : view().title} />
        </label>
        <Action type="submit" variant="primary">
          {add ? "追加" : "名前を変更"}
        </Action>
      </form>
    );
  }
  return (
    <>
      <div class={styles.viewBar}>
        <ViewTabs
          group={model.group}
          user={model.user}
          items={items()}
          selected={view().key}
          mode={view().mode}
        />
        <Popover open={adding()} onOpenChange={setAdding}>
          <PopoverTrigger class={styles.tool} aria-label="ビューを追加">
            <Icon name="plus" />
          </PopoverTrigger>
          <PopoverContent class={ui.popover} align="end">
            <PopoverTitle>ビューを追加</PopoverTitle>
            {nameForm(true)}
            {props.share && (
              <Action
                onClick={() => {
                  setAdding(false);
                  props.share?.();
                }}
              >
                現在の条件を共有設定付きで保存
              </Action>
            )}
            <p role="alert">{model.error()}</p>
          </PopoverContent>
        </Popover>
        <Popover open={open()} onOpenChange={setOpen}>
          <PopoverTrigger class={styles.manage} aria-label="ビュー設定" title="ビュー設定">
            <Icon name="settings" />
            <span>ビュー設定</span>
          </PopoverTrigger>
          <PopoverContent class={ui.popover} align="end">
            <PopoverTitle>{view().title}</PopoverTitle>
            <div class={styles.settings}>
              {!model.shared && nameForm(false)}
              {props.edit && (
                <Action
                  onClick={() => {
                    setOpen(false);
                    props.edit?.();
                  }}
                >
                  ビューを編集
                </Action>
              )}
              <Action onClick={() => model.copy(view().title + " のコピー", true)}>複製</Action>
              <Action
                disabled={first() === view().key}
                onClick={() => {
                  if (model.setFirst()) setFirst(view().key);
                }}
              >
                {first() === view().key ? "最初に開くビューです" : "最初に開く"}
              </Action>
              {view().mode === "list" && (
                <label class={styles.details}>
                  <Check
                    checked={!!view().grouped}
                    change={(grouped) => model.update({ grouped })}
                  />
                  ステータスでグループ分け
                </label>
              )}
              {model.directory && (
                <label class={styles.details}>
                  <Check
                    checked={view().details !== false}
                    change={(details) => model.update({ details })}
                  />
                  予定期間を表示
                </label>
              )}
              {view().key.startsWith("local-") && (
                <Action
                  onClick={() => {
                    if (confirm("このビューを削除しますか？ 一覧のデータは残ります。"))
                      model.remove();
                  }}
                >
                  ビューを削除
                </Action>
              )}
              <small>個人設定はこのブラウザに保存されます。</small>
              <Action
                onClick={() => {
                  if (
                    confirm(
                      "標準ビューの設定とタブの順番、最初に開くビューを元に戻します。追加したビューは残ります。",
                    )
                  )
                    model.reset();
                }}
              >
                初期設定に戻す
              </Action>
              <p role="alert">{model.error()}</p>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      <p role="alert">{model.error()}</p>
    </>
  );
}
