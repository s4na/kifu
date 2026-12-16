import { withReturn } from "../../app/pages";
import { ItemPicker } from "../selection/ItemPicker";
import type { ItemOption } from "../../generated/bindings";

import ui from "../../design/components.module.css";
import { Action, Icon } from "../../design/ui";
import { kinds } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import styles from "./Sidebar.module.css";
export function Sidebar(props: {
  workspace: Pick<
    Workspace,
    | "active"
    | "all"
    | "config"
    | "nav"
    | "setNav"
    | "name"
    | "select"
    | "edit"
    | "tab"
    | "openInitiative"
    | "initiativeId"
    | "openReviews"
    | "pending"
  >;
}) {
  const { active, config, nav, setNav, name, select, edit, tab } = props.workspace;
  const bar = `${ui.bar} ${styles.bar}`;

  function navigate(option?: ItemOption) {
    if (!option) return;
    const row = props.workspace.all().find((i) => i.id === option.id);
    if (!row) return;
    setNav(false);
    if (row.kind === "issue") {
      edit(row);
      return;
    }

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
    <aside class={nav() ? styles.sidebar + " " + styles.expanded : styles.sidebar}>
      <h1>
        <span class={styles.crest}>
          <Icon name="brand" size={22} />
        </span>
        棋譜 <small>{config().mode}</small>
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
      <a href={withReturn("/search")}>
        <Icon name="search" />
        全文検索 <small>⌘K</small>
      </a>
      <a
        href="/issues"
        aria-current={tab() === "base" && name() === "すべてのイシュー" ? "page" : undefined}
      >
        <Icon name="issue" />
        すべてのイシュー
      </a>
      <a href="/reviews">
        <Icon name="review" />
        未確認 <small>{props.workspace.pending()}</small>
      </a>
      <a
        href="/archive"
        aria-current={tab() === "base" && name() === "アーカイブ" ? "page" : undefined}
      >
        <Icon name="archive" />
        アーカイブ
      </a>
      <a href={withReturn("/activity")}>
        <Icon name="activity" />
        アクティビティ
      </a>
      <a href={withReturn("/settings/sprints")}>
        <Icon name="schedule" />
        スプリント設定
      </a>
      {(["initiative", "project"] as const).map((kind) => (
        <section>
          <h3>
            {kinds[kind]}{" "}
            <button aria-label={kinds[kind] + "を追加"} onClick={() => edit({ kind })}>
              ＋
            </button>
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
              <button aria-label={i.title + " を編集"} onClick={() => edit(i)}>
                …
              </button>
            </div>
          ))}
        </section>
      ))}
    </aside>
  );
}
