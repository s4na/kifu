import { iconText } from "./icons";
import { actionClass } from "./action";
import { createTabOrder } from "./tabOrder";
import { For, createMemo, omit, onCleanup } from "solid-js";
import type { JSX } from "@solidjs/web";
import { TabsList, TabsTab } from "@ui-sdk/solid/tabs";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/solid/checkbox";
import "./tokens.css";
import "./base.css";
import styles from "./components.module.css";

export { CountProgress } from "./CountProgress";

const paths: Record<string, string> = {
  people:
    "M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M16 4a3.5 3.5 0 0 1 0 7M17 13a5 5 0 0 1 5 5v2",
  dashboard: "M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z",
  list: "M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11",
  kanban: "M3 4h4v12H3zM10 4h4v16h-4zM17 4h4v8h-4z",
  gantt: "M3 3v18M6 6h8M10 12h11M6 18h10",
  schedule: "M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2",
  filter: "M3 6h18M6 12h12M10 18h4",
  settings: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  plus: "M5 12h14M12 5v14",
  project: "M3 5h7l2 3h9v11H3z",
  initiative: "M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0",
  issue: "M21 12a9 9 0 1 1-9-9m-4 9 4 4 9-12",
  bell: "M18 8a6 6 0 0 0-12 0c0 5-2 7-3 9h18c-1-2-3-4-3-9M10 21h4",
  chat: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM8 9h8M8 13h5",
  review: "M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5",
  close: "M6 6l12 12M18 6 6 18",
  link: "M10 13a5 5 0 0 0 7 .4l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.4l-3 3a5 5 0 0 0 7 7l2-2",
  check: "M4 12l5 5L20 6",
  back: "M20 12H4M11 5l-7 7 7 7",
  maximize: "M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7",
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6",
  activity: "M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v5l3 2",
  archive: "M3 4h18v4H3zM5 8v12h14V8m-9 4h4",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6",
  brand: "M12 2 5 5 3 21h18L19 5zM9 9h6m-7 4h8m-4-4v8",
  menu: "M3 6h18M3 12h18M3 18h18",
};
export const iconNames = Object.keys(paths);
export function Icon(props: { name: string; size?: number }) {
  return (
    <svg
      width={props.size || 16}
      height={props.size || 16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={paths[props.name]} />
    </svg>
  );
}
export function StatusDot(props: { label: string }) {
  return <small class={styles.statusDot} role="img" aria-label={props.label} />;
}

function onBackdrop(e: MouseEvent & { currentTarget: HTMLDialogElement }) {
  if (e.target !== e.currentTarget) return false;
  const rect = e.currentTarget.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX >= rect.right ||
    e.clientY < rect.top ||
    e.clientY >= rect.bottom
  );
}

export function Dialog(props: {
  bind: (element: HTMLDialogElement) => void;
  "aria-label": string;
  "data-voice"?: string;
  class?: string;
  closeInHeader?: boolean;
  onDismiss?: () => void;
  onClose?: () => void;
  children: JSX.Element;
}) {
  let startedOutside = false;
  function dismiss(dialog: HTMLDialogElement) {
    if (props.onDismiss) props.onDismiss();
    else dialog.close();
  }
  return (
    <dialog
      ref={props.bind}
      class={props.class}
      aria-label={props["aria-label"]}
      data-voice={props["data-voice"]}
      onPointerDown={(e) => {
        startedOutside = onBackdrop(e);
      }}
      onClick={(e) => {
        const outside = startedOutside && onBackdrop(e);
        startedOutside = false;
        if (outside) dismiss(e.currentTarget);
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        dismiss(e.currentTarget);
      }}
      onClose={(e) => {
        if (e.target !== e.currentTarget) return;
        startedOutside = false;
        props.onClose?.();
      }}
    >
      {props.children}
      {!props.closeInHeader && (
        <Action
          class={styles.dialogClose}
          label="閉じる"
          onClick={(e) => dismiss(e.currentTarget.closest("dialog")!)}
        >
          <Icon name="close" size={20} />
        </Action>
      )}
    </dialog>
  );
}

export function Action(
  props: JSX.IntrinsicElements["button"] & {
    icon?: string;
    variant?: "primary";
    label?: string;
  },
) {
  const attrs = omit(props, "icon", "variant", "label", "children", "class", "type");
  return (
    <button
      type={props.type ?? "button"}
      class={props.class || actionClass(props.variant)}
      aria-label={props.label}
      title={props.label}
      {...attrs}
    >
      {props.icon && <Icon name={props.icon} />}
      {props.children}
    </button>
  );
}
export function SegmentedControl<T extends string>(props: {
  label: string;
  name: string;
  options: Record<T, string>;
  value: T;
  change: (value: T) => void;
}) {
  return (
    <div class={styles.segments} role="radiogroup" aria-label={props.label}>
      <span aria-hidden="true">{props.label}</span>
      <div>
        {(Object.keys(props.options) as T[]).map((key) => (
          <label>
            <input
              type="radio"
              name={props.name}
              value={key}
              checked={props.value === key}
              onChange={() => props.change(key)}
            />
            {props.options[key]}
          </label>
        ))}
      </div>
    </div>
  );
}
export function ViewTabs(props: {
  group: string;
  user?: string;
  items: { key: string; mode?: string; title: string }[];
  selected: string;
  mode: string;
}) {
  const items = createMemo(() => new Map(props.items.map((v) => [v.key, v])));
  const order = createTabOrder("kifu.tabs." + props.group + "." + (props.user ?? ""), () => [
    ...items().keys(),
  ]);
  // The SDK reveals the tab on selection. Keep it in view when the list itself shrinks.
  const resize = new ResizeObserver(([{ target }]) => {
    const tab = target.querySelector('[aria-selected="true"]');
    if (!tab || target.scrollWidth <= target.clientWidth) return;
    const list = target.getBoundingClientRect();
    const selected = tab.getBoundingClientRect();
    if (selected.left < list.left) target.scrollLeft += selected.left - list.left;
    else if (selected.right > list.right) target.scrollLeft += selected.right - list.right;
  });
  onCleanup(() => resize.disconnect());
  return (
    <TabsList
      ref={(list) => resize.observe(list)}
      class={styles.viewTabs}
      aria-label="ビュー"
      onDragOver={order.over}
      onDragLeave={order.leave}
      onDrop={order.drop}
    >
      <For each={order.ordered()}>
        {(key) => (
          <TabsTab
            value={key}
            draggable="true"
            data-tab-key={key}
            onDragStart={order.start}
            onDragEnd={order.clear}
            onKeyDown={order.keyboard}
            aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
            title={items().get(key)?.title + "\nドラッグまたは Alt + Shift + ← → で並べ替え"}
          >
            <Icon name={key === props.selected ? props.mode : (items().get(key)?.mode ?? "list")} />
            <span>{iconText(items().get(key)?.title ?? "")}</span>
          </TabsTab>
        )}
      </For>
    </TabsList>
  );
}
export function Tag(props: { name: string; onClick: () => void }) {
  return (
    <Action
      class={styles.tag}
      aria-label={"タグ「" + props.name + "」で絞り込む"}
      onClick={props.onClick}
    >
      {props.name}
    </Action>
  );
}
export function Check(props: {
  label?: string;
  checked: boolean;
  pending?: boolean;
  change?: (done: boolean) => void;
}) {
  return (
    <Checkbox
      class={styles.check}
      aria-label={props.label}
      checked={props.checked}
      disabled={props.pending || !props.change}
      onCheckedChange={(value) => props.change?.(value === true)}
    >
      <CheckboxIndicator>✓</CheckboxIndicator>
    </Checkbox>
  );
}
