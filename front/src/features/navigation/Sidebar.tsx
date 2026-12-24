import { iconText } from "../../design/icons";
import { LoadMore } from "../issues/LoadMore";
import { createRange } from "./range";
import { createOrderActions } from "../../app/order";
import { createEffect, createMemo, createSignal } from "solid-js";
import { browserURL, currentURL, pagesDemo } from "../../app/route";
import { withReturn } from "../../app/pages";
import { ItemPicker } from "../selection/ItemPicker";
import type { ItemOption } from "../../generated/bindings";

import ui from "../../design/components.module.css";
import { Action, Icon, StatusDot } from "../../design/ui";
import { kinds } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import styles from "./Sidebar.module.css";

// Page navigation reloads the document. Keep this pane independent of the main scroll.
function restoreSidebar(el: HTMLElement) {
  const key = "kifu.sidebar.scrollTop";
  try {
    const top = Number(sessionStorage.getItem(key));
    if (top > 0)
      requestAnimationFrame(() => {
        el.scrollTop = top;
      });
    el.addEventListener("scroll", () => {
      try {
        sessionStorage.setItem(key, String(el.scrollTop));
      } catch {
        // Navigation still works when browser storage is unavailable.
      }
    });
  } catch {
    // The browser may block sessionStorage.
  }
}

function createDisclosure(key: string) {
  const [collapsed, setCollapsed] = createSignal(false);
  try {
    setCollapsed(localStorage.getItem(key) === "true");
  } catch {
    // Storage is optional.
  }
  function toggle() {
    const next = !collapsed();
    setCollapsed(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      // The current layout still works without persistence.
    }
  }
  return { collapsed, toggle };
}

export function Sidebar(props: {
  openSearch: () => void;
  workspace: Pick<
    Workspace,
    | "reorder"
    | "reordering"
    | "dashboard"
    | "active"
    | "all"
    | "config"
    | "nav"
    | "setNav"
    | "name"
    | "select"
    | "edit"
    | "editById"
    | "handleWriteError"
    | "tab"
    | "openInitiative"
    | "initiativeId"
    | "pending"
  >;
}) {
  const { active, config, nav, setNav, name, select, edit, tab } = props.workspace;
  const environment = () => (config().mode === "production" ? "" : config().mode);
  const sidebar = createDisclosure("kifu.sidebar.collapsed");
  const [ordering, setOrdering] = createSignal<string>();
  const rowsByKind = {
    initiative: createMemo(() => active("initiative")),
    project: createMemo(() => active("project")),
  };
  const actions = {
    initiative: createOrderActions(rowsByKind.initiative, props.workspace, "sidebar"),
    project: createOrderActions(rowsByKind.project, props.workspace, "sidebar"),
  };
  const sections = {
    initiative: createDisclosure("kifu.sidebar.initiative.collapsed"),
    project: createDisclosure("kifu.sidebar.project.collapsed"),
  };
  let toggle: HTMLButtonElement;
  let menu: HTMLElement;
  createEffect(nav, (open) => {
    if (!open) return;
    function outside(event: Event) {
      if (
        event.target instanceof Node &&
        !menu.contains(event.target) &&
        !toggle.contains(event.target)
      )
        setNav(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && toggle.offsetWidth) {
        setNav(false);
        toggle.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  });
  const bar = `${ui.bar} ${styles.bar}`;

  const openSearch = (e: MouseEvent) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      props.openSearch();
    }
  };
  function navigate(option?: ItemOption) {
    if (!option) return;
    if (option.kind === "issue") {
      setNav(false);
      void props.workspace.editById(option.id).catch(props.workspace.handleWriteError);
      return;
    }
    const row = props.workspace.all().find((i) => i.id === option.id);
    if (!row) return;
    setNav(false);

    if (row.kind === "initiative") props.workspace.openInitiative(row);
    else select(row.title, "under:" + row.id);
  }
  const canOrder = (kind: "initiative" | "project") =>
    !config().read_only && rowsByKind[kind]().length > 1;
  const selected = Number(currentURL().pathname.split("/")[2]);
  const ranges = {
    initiative: createRange(rowsByKind.initiative, 6, "kifu.sidebar.initiatives", selected),
    project: createRange(rowsByKind.project, 6, "kifu.sidebar.projects", selected),
  };
  return (
    <aside
      data-collapsed={sidebar.collapsed() ? "" : undefined}
      ref={restoreSidebar}
      class={nav() ? styles.sidebar + " " + styles.expanded : styles.sidebar}
    >
      <h1>
        <a href={browserURL("/")} class={styles.home} aria-label="棋譜 トップページ">
          <span class={styles.crest}>
            <Icon name="brand" size={22} />
          </span>
          棋譜
        </a>
        {(environment() || pagesDemo || config().read_only) && (
          <span class={styles.mode}>
            {environment() && <small>{environment()}</small>}
            {pagesDemo && <span>ブラウザに保存</span>}
            {config().read_only && <span>閲覧のみ</span>}
          </span>
        )}
        <Action
          class={styles.collapse}
          icon="menu"
          aria-expanded={sidebar.collapsed() ? "false" : "true"}
          label={sidebar.collapsed() ? "サイドバーを開く" : "サイドバーを閉じる"}
          onClick={sidebar.toggle}
        />
        <Action
          icon={nav() ? "close" : "menu"}
          aria-expanded={nav() ? "true" : "false"}
          ref={(el) => {
            toggle = el;
          }}
          aria-controls="sidebar-menu"
          class={styles.navToggle}
          label="ナビゲーション"
          onClick={() => setNav(!nav())}
        />
      </h1>
      <nav
        id="sidebar-menu"
        ref={(el) => {
          menu = el;
        }}
        class={styles.menu}
      >
        {pagesDemo && (
          <Action onClick={() => window.dispatchEvent(new Event("kifu-reset"))}>
            デモを初期状態に戻す
          </Action>
        )}
        {(pagesDemo || environment() === "demo") && (
          <a href={pagesDemo ? "./design.html" : "/design"} target="_self">
            <Icon name="dashboard" />
            デザインシステム
          </a>
        )}
        <div class={styles.search}>
          <ItemPicker
            field="jump"
            scope="all"
            label="項目を検索"
            placeholder="項目名・ID で検索"
            action
            compact
            changed={navigate}
          />
        </div>
        <a href={browserURL(withReturn("/search"))} onClick={openSearch}>
          <Icon name="search" />
          全文検索 <small>⌘K</small>
        </a>
        <a href={browserURL("/")} aria-current={props.workspace.dashboard ? "page" : undefined}>
          <Icon name="dashboard" />
          今日
        </a>
        {(["initiative", "project"] as const).map((kind) => (
          <a
            href={browserURL("/" + kind + "s")}
            aria-current={currentURL().pathname === "/" + kind + "s" ? "page" : undefined}
          >
            <Icon name={kind} />
            {kinds[kind]}
          </a>
        ))}
        <a
          href={browserURL("/issues")}
          aria-current={
            !props.workspace.dashboard &&
            ((currentURL().pathname === "/issues" && currentURL().searchParams.has("tab")) ||
              (["/", "/issues"].includes(currentURL().pathname) &&
                tab() === "base" &&
                name() === "すべてのイシュー"))
              ? "page"
              : undefined
          }
        >
          <Icon name="issue" />
          イシュー
        </a>
        {config().me && (
          <a
            href={browserURL("/issues?q=assignee:me")}
            aria-current={
              currentURL().pathname === "/issues" &&
              !currentURL().searchParams.has("tab") &&
              currentURL().searchParams.get("q") === "assignee:me"
                ? "page"
                : undefined
            }
          >
            <Icon name="check" />
            自分の担当
          </a>
        )}
        {!pagesDemo && !config().browser_dictation && !config().read_only && (
          <a href="/chat" aria-current={currentURL().pathname === "/chat" ? "page" : undefined}>
            <Icon name="chat" />
            チャット
          </a>
        )}
        <a
          href={browserURL("/reviews")}
          aria-current={currentURL().pathname.startsWith("/reviews") ? "page" : undefined}
        >
          <Icon name="review" />
          未確認 {props.workspace.pending() > 0 && <StatusDot label="未確認あり" />}
        </a>
        <a
          href={browserURL("/archive")}
          aria-current={tab() === "base" && name() === "アーカイブ" ? "page" : undefined}
        >
          <Icon name="archive" />
          アーカイブ
        </a>
        <a
          href={browserURL("/work")}
          aria-current={currentURL().pathname === "/work" ? "page" : undefined}
        >
          <Icon name="schedule" />
          カレンダー
        </a>
        <a
          href={browserURL("/activity")}
          aria-current={currentURL().pathname === "/activity" ? "page" : undefined}
        >
          <Icon name="activity" />
          アクティビティ
        </a>
        {config().directory && (
          <a
            href={browserURL("/members")}
            aria-current={currentURL().pathname === "/members" ? "page" : undefined}
          >
            <Icon name="people" />
            メンバーとグループ
          </a>
        )}
        <a
          href={browserURL("/settings")}
          aria-current={
            currentURL().pathname === "/settings"
              ? "page"
              : currentURL().pathname === "/calendars"
                ? "location"
                : undefined
          }
        >
          <Icon name="settings" />
          設定
        </a>
        {(["initiative", "project"] as const).map((kind) => (
          <section>
            <h3>
              <Action
                aria-expanded={sections[kind].collapsed() ? "false" : "true"}
                onClick={sections[kind].toggle}
              >
                <span aria-hidden="true">{sections[kind].collapsed() ? "▸" : "▾"}</span>
                {kinds[kind]}
              </Action>
              {canOrder(kind) && !sections[kind].collapsed() && (
                <Action
                  label={kinds[kind] + "の並べ替え"}
                  aria-pressed={ordering() === kind ? "true" : "false"}
                  onClick={() => setOrdering(ordering() === kind ? undefined : kind)}
                >
                  {ordering() === kind ? "完了" : "並べ替え"}
                </Action>
              )}
              {!config().read_only && (
                <Action aria-label={kinds[kind] + "を追加"} onClick={() => edit({ kind })}>
                  ＋
                </Action>
              )}
            </h3>
            {!sections[kind].collapsed() &&
              (ordering() === kind ? rowsByKind[kind]() : ranges[kind].visible()).map((i) => (
                <div class={bar} {...(canOrder(kind) ? actions[kind].drag(i) : {})}>
                  <a
                    class={styles.title}
                    draggable={canOrder(kind) ? "false" : undefined}
                    href={browserURL("/" + kind + "s/" + i.id)}
                    aria-current={
                      currentURL().pathname === "/" + kind + "s/" + i.id ? "page" : undefined
                    }
                  >
                    <Icon name={kind} />
                    {iconText(i.title)}
                  </a>
                  {ordering() === kind ? (
                    actions[kind].buttons(i)
                  ) : (
                    <Action
                      aria-label={i.title + (config().read_only ? " の詳細" : " を編集")}
                      onClick={() => edit(i)}
                    >
                      …
                    </Action>
                  )}
                </div>
              ))}
            {!sections[kind].collapsed() && ordering() !== kind && (
              <LoadMore paging={ranges[kind].paging} column="" />
            )}
          </section>
        ))}
      </nav>
    </aside>
  );
}
