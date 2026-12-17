import { Notifications } from "../notifications/Notifications";
import { withReturn } from "../../app/pages";
import { ItemPicker } from "../selection/ItemPicker";
import type { ItemOption } from "../../generated/bindings";

import ui from "../../design/components.module.css";
import { Action, Icon } from "../../design/ui";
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

export function Sidebar(props: {
  openSearch: () => void;
  workspace: Pick<
    Workspace,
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
    | "openReviews"
    | "pending"
  >;
}) {
  const { active, config, nav, setNav, name, select, edit, tab } = props.workspace;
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
  function shortcuts(kind: "initiative" | "project") {
    const rows = active(kind);
    const picked = rows.find((i) => location.pathname === "/" + kind + "s/" + i.id);
    const first = rows.slice(0, 6);
    return picked && !first.includes(picked) ? [picked, ...first.slice(0, 5)] : first;
  }
  return (
    <aside
      ref={restoreSidebar}
      class={nav() ? styles.sidebar + " " + styles.expanded : styles.sidebar}
    >
      <h1>
        <a href="/" class={styles.home} aria-label="棋譜 トップページ">
          <span class={styles.crest}>
            <Icon name="brand" size={22} />
          </span>
          棋譜
        </a>{" "}
        <span class={styles.mode}>
          <small>{config().mode}</small>
          <span>
            {config().workspace === "team" ? "チーム" : "個人"}
            {config().read_only && "・閲覧のみ"}
          </span>
        </span>
        <Action
          icon="menu"
          class={styles.navToggle}
          label="ナビゲーション"
          onClick={() => setNav(!nav())}
        />
      </h1>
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
      <a href={withReturn("/search")} onClick={openSearch}>
        <Icon name="search" />
        全文検索 <small>⌘K</small>
      </a>
      <a href="/" aria-current={props.workspace.dashboard ? "page" : undefined}>
        <Icon name="dashboard" />
        ダッシュボード
      </a>
      <a
        href="/issues"
        aria-current={
          !props.workspace.dashboard &&
          ["/", "/issues"].includes(location.pathname) &&
          tab() === "base" &&
          name() === "すべてのイシュー"
            ? "page"
            : undefined
        }
      >
        <Icon name="issue" />
        すべてのイシュー
      </a>
      {config().me && (
        <a
          href="/issues?q=assignee:me"
          aria-current={
            location.pathname === "/issues" &&
            new URLSearchParams(location.search).get("q") === "assignee:me"
              ? "page"
              : undefined
          }
        >
          <Icon name="check" />
          自分の担当
        </a>
      )}
      <Notifications workspace={props.workspace} />
      <a
        href="/reviews"
        aria-current={location.pathname.startsWith("/reviews") ? "page" : undefined}
      >
        <Icon name="review" />
        未確認 <small class={styles.count}>{props.workspace.pending()}</small>
      </a>
      <a
        href="/archive"
        aria-current={tab() === "base" && name() === "アーカイブ" ? "page" : undefined}
      >
        <Icon name="archive" />
        アーカイブ
      </a>
      <a href="/activity" aria-current={location.pathname === "/activity" ? "page" : undefined}>
        <Icon name="activity" />
        アクティビティ
      </a>
      {config().directory && (
        <a href="/members" aria-current={location.pathname === "/members" ? "page" : undefined}>
          <Icon name="people" />
          メンバーとグループ
        </a>
      )}
      <a href="/calendars" aria-current={location.pathname === "/calendars" ? "page" : undefined}>
        <Icon name="schedule" />
        営業日カレンダー
      </a>
      <a href="/settings" aria-current={location.pathname === "/settings" ? "page" : undefined}>
        <Icon name="settings" />
        設定
      </a>
      {(["initiative", "project"] as const).map((kind) => (
        <section>
          <h3>
            {kinds[kind]}{" "}
            {!config().read_only && (
              <button aria-label={kinds[kind] + "を追加"} onClick={() => edit({ kind })}>
                ＋
              </button>
            )}
          </h3>
          {shortcuts(kind).map((i) => (
            <div class={bar}>
              <a
                class={styles.title}
                href={"/" + kind + "s/" + i.id}
                aria-current={location.pathname === "/" + kind + "s/" + i.id ? "page" : undefined}
              >
                <Icon name={kind} />
                {i.title}
              </a>
              <button
                aria-label={i.title + (config().read_only ? " の詳細" : " を編集")}
                onClick={() => edit(i)}
              >
                …
              </button>
            </div>
          ))}
        </section>
      ))}
    </aside>
  );
}
