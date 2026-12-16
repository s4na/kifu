import ui from "../../design/components.module.css";
import { Action, Icon } from "../../design/ui";
import { kinds } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import styles from "./Sidebar.module.css";
export function Sidebar(props: {
  openSettings: () => void;
  workspace: Pick<
    Workspace,
    | "active"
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
      <button
        aria-current={tab() === "base" && name() === "すべてのイシュー" ? "page" : undefined}
        onClick={() => select("すべてのイシュー", config().query)}
      >
        <Icon name="issue" />
        すべてのイシュー
      </button>
      <button onClick={() => props.workspace.openReviews()}>
        <Icon name="review" /> 未確認 <small>{props.workspace.pending()}</small>
      </button>
      <button
        aria-current={tab() === "base" && name() === "アーカイブ" ? "page" : undefined}
        onClick={() => select("アーカイブ", "archived:true")}
      >
        <Icon name="archive" />
        アーカイブ
      </button>
      <button onClick={props.openSettings}>
        <Icon name="schedule" />
        スプリント設定
      </button>
      {(["initiative", "project"] as const).map((kind) => (
        <section>
          <h3>
            {kinds[kind]}{" "}
            <button aria-label={kinds[kind] + "を追加"} onClick={() => edit({ kind })}>
              ＋
            </button>
          </h3>
          {active(kind).map((i) => (
            <div class={bar}>
              <button
                class={styles.title}
                aria-current={
                  (
                    kind === "initiative"
                      ? props.workspace.initiativeId() === i.id
                      : !props.workspace.initiativeId() && tab() === "base" && name() === i.title
                  )
                    ? "page"
                    : undefined
                }
                onClick={() =>
                  kind === "initiative"
                    ? props.workspace.openInitiative(i)
                    : select(i.title, "under:" + i.id)
                }
              >
                <Icon name={kind} />
                {i.title}
              </button>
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
