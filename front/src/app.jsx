import ui from "./design/components.module.css";
import voice from "./voice.module.css";
import styles from "./app.module.css";
import { watchReload } from "./reload";
import { Comments } from "./comments";
import { Action, Icon, Tag, ViewTabs } from "./design/ui";
import { Voice } from "./voice";
import { Popover, PopoverTrigger, PopoverContent, PopoverTitle } from "@ui-sdk/solid/popover";
import { Tabs, TabsPanel } from "@ui-sdk/solid/tabs";
import { api } from "./api";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/solid/segmented-control";
import { Input } from "@ui-sdk/solid/input";
import { render } from "@solidjs/web";
import { Board } from "./board";
import { Textarea } from "@ui-sdk/solid/textarea";
import { createSignal, For } from "solid-js";

const statuses = {
  backlog: "いつかやる",
  todo: "やる",
  in_progress: "やってる",
  waiting: "まってる",
  done: "完了",
};
const modes = { list: "リスト", kanban: "かんばん", schedule: "スケジュール" };
const kinds = {
  initiative: "イニシアチブ",
  project: "プロジェクト",
  issue: "イシュー",
  view: "ビュー",
};
const options = (obj) =>
  Object.entries(obj).map(([value, name]) => <option value={value}>{name}</option>);
const bar = `${ui.bar} ${styles.bar}`;
function timestamp(value) {
  return value ? <time datetime={value}>{new Date(value).toLocaleString("ja-JP")}</time> : "不明";
}
function tree(rows) {
  const ids = new Set(rows.map((i) => i.id)),
    children = new Map();
  for (const item of rows) {
    const key = ids.has(item.parent_id) ? item.parent_id : 0;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(item);
  }
  function branch(id, depth) {
    return (children.get(id) || []).flatMap((item) => [
      { item, depth },
      ...branch(item.id, depth + 1),
    ]);
  }
  return branch(0, 0);
}
function App() {
  const [all, setAll] = createSignal([]),
    [issues, setIssues] = createSignal([]);
  const [mode, setMode] = createSignal("list"),
    [query, setQuery] = createSignal("");
  const [name, setName] = createSignal("すべてのイシュー"),
    [error, setError] = createSignal("");
  const [config, setConfig] = createSignal({ mode: "", query: "" }),
    [draft, setDraft] = createSignal(null);
  const [filterOpen, setFilterOpen] = createSignal(false),
    [settingsOpen, setSettingsOpen] = createSignal(false);
  const [nav, setNav] = createSignal(false);
  const [views, setViews] = createSignal([]);
  const [tab, setTab] = createSignal("base");
  const [base, setBase] = createSignal({ title: "すべてのイシュー", query: "", mode: "list" });
  const currentView = () => views().find((v) => String(v.id) === tab());
  let revision = 0;
  const dialog = () => document.querySelector("dialog");
  async function refresh(filter = query()) {
    const current = ++revision;
    try {
      const [a, i] = await Promise.all([
        api("list", { query: "archived:all" }),
        api("list", { kind: "issue", query: filter }),
      ]);
      if (current === revision) {
        const next = a.filter((i) => i.kind === "view" && !i.archived_at);
        const previous = currentView();
        if (JSON.stringify(next) !== JSON.stringify(views())) setViews(next);
        setAll(a);
        const selected = next.find((v) => String(v.id) === tab());
        if (tab() !== "base" && !selected) return switchTab("base");
        if (selected && previous && JSON.stringify(selected) !== JSON.stringify(previous))
          return switchTab(tab(), selected);
        setIssues(i);
        setError("");
      }
    } catch (e) {
      setError(e.message);
    }
  }
  function select(title, q, m = "list") {
    setNav(false);
    const page = { title, query: q, mode: m };
    setBase(page);
    switchTab("base", page);
  }
  function switchTab(
    value,
    view = value === "base" ? base() : views().find((v) => String(v.id) === value),
  ) {
    if (!view) return;
    setTab(value);
    setName(view.title);
    setQuery(view.query || "");
    setMode(view.mode);
    setIssues([]);
    return refresh(view.query || "");
  }
  api("config")
    .then((c) => {
      setConfig(c);
      const previous = history.state?.kifuReload;
      if (previous) {
        history.replaceState(null, "");
        setBase(previous.base);
        switchTab(previous.tab, previous.view);
      } else select("すべてのイシュー", c.query);
      watchReload(() => {
        history.replaceState(
          {
            kifuReload: {
              base: base(),
              tab: tab(),
              view: { title: name(), query: query(), mode: mode() },
            },
          },
          "",
        );
      });
    })
    .catch((e) => setError(e.message));
  window.addEventListener("focus", () => {
    if (!dialog().open) refresh();
  });
  const [todos, setTodos] = createSignal([]);
  function addTodo() {
    setTodos((items) => [...items, { title: "", done: false }]);
    requestAnimationFrame(() => {
      const field = dialog().querySelector(
        `.${styles.todoEditor} .${styles.todoRow}:last-of-type input[type=text]`,
      );
      if (field instanceof HTMLInputElement) field.focus();
    });
  }
  function edit(item) {
    setTodos((item.todos || []).map((todo) => ({ ...todo })));
    setError("");
    setDraft({ ...item });
    dialog().showModal();
  }
  async function mutate(path, data) {
    try {
      const saved = await api(path, data);
      dialog().close();
      setDraft(null);
      await refresh();
      if (path === "save" && data.kind === "view" && "id" in saved)
        await switchTab(String(saved.id), saved);
    } catch (e) {
      setError(e.message);
    }
  }
  function save(e) {
    e.preventDefault();
    const { tags, parent_id, ...data } = Object.fromEntries(new FormData(e.currentTarget));
    mutate("save", {
      ...draft(),
      ...(draft().kind === "issue" && { todos: todos().filter((t) => t.title.trim()) }),
      ...data,
      ...(typeof tags === "string" && {
        tags: tags.split(/[\s,、，]+/u).filter(Boolean),
      }),
      ...(parent_id && { parent_id: Number(parent_id) }),
    });
  }
  const active = (kind) => all().filter((x) => x.kind === kind && !x.archived_at);
  const metadata = (i) => (
    <div class={styles.metadata}>
      {i.tags?.map((tag) => (
        <Tag name={tag} onClick={() => select("#" + tag, "tag:" + tag, mode())} />
      ))}
      <small>{i.due}</small>
    </div>
  );
  const card = (i, depth = 0) => (
    <article style={{ "margin-left": depth * 20 + "px" }}>
      <button class={styles.title} onClick={() => edit(i)}>
        <small>#{i.id}</small> {i.title}
      </button>
      {metadata(i)}
      <select
        aria-label={i.title + " のステータス"}
        data-status={i.status}
        value={i.status}
        onChange={(e) => mutate("save", { ...i, status: e.target.value })}
      >
        {options(statuses)}
      </select>
      <button
        aria-label={i.title + " にサブイシューを追加"}
        onClick={() => edit({ kind: "issue", parent_id: i.id })}
      >
        ＋
      </button>
    </article>
  );
  function board() {
    const rows = issues();
    if (mode() === "kanban")
      return (
        <Board
          rows={rows}
          statuses={statuses}
          edit={edit}
          refresh={refresh}
          onError={setError}
          metadata={metadata}
        />
      );
    if (!rows.length) return <p>該当するイシューはありません。</p>;
    if (mode() === "list") return tree(rows).map(({ item, depth }) => card(item, depth));
    const keys = [...new Set(rows.map((i) => i.due || "期限なし"))].sort();
    return (
      <div class={styles.schedule}>
        {keys.map((key) => {
          const group = rows.filter((i) => (i.due || "期限なし") === key);
          return (
            <section>
              <h3>
                {key} · {group.length}
              </h3>
              {group.map((i) => card(i))}
            </section>
          );
        })}
      </div>
    );
  }
  function panel() {
    return (
      <>
        <p role="alert">{error()}</p>
        {query() === "archived:true" &&
          all()
            .filter((i) => i.archived_at && i.kind !== "issue")
            .map((i) => (
              <button onClick={() => edit(i)}>
                {kinds[i.kind]} · {i.title}
              </button>
            ))}
        {board()}
      </>
    );
  }
  function editor() {
    const i = draft();
    if (!i) return null;
    const parents = i.kind === "project" ? ["initiative"] : ["project", "issue"];
    return (
      <>
        <form onSubmit={save}>
          <h2>
            {kinds[i.kind]}
            {i.id ? " #" + i.id : "を追加"}
          </h2>
          <div class={styles.field}>
            <label for="item-title">タイトル</label>
            <div class={voice.speechField}>
              <input id="item-title" type="text" name="title" required value={i.title || ""} />
              <Voice label="タイトル" />
            </div>
          </div>
          {["project", "issue"].includes(i.kind) && (
            <label>
              親
              <select name="parent_id" value={i.parent_id || 0}>
                <option value="0">なし</option>
                {all()
                  .filter((p) => p.id !== i.id && parents.includes(p.kind))
                  .map((p) => (
                    <option value={p.id}>
                      #{p.id} {p.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {i.kind === "issue" && (
            <>
              <label>
                ステータス
                <select name="status" value={i.status || "backlog"}>
                  {options(statuses)}
                </select>
              </label>
              <label>
                タグ（空白・カンマ区切り）
                <Input
                  name="tags"
                  aria-label="タグ"
                  defaultValue={i.tags?.join(" ") || ""}
                  placeholder="UI, デザイン"
                />
              </label>
              <label>
                期限
                <input type="date" name="due" value={i.due || ""} />
              </label>
              <div class={styles.field}>
                <label for="body">本文</label>
                <div class={voice.speechField}>
                  <Textarea
                    id="body"
                    name="body"
                    rows={3}
                    defaultValue={i.body || ""}
                    placeholder="内容やメモを入力"
                  />
                  <Voice label="本文" />
                </div>
              </div>
              <fieldset class={styles.todoEditor}>
                <legend>Todo</legend>
                <For each={todos()}>
                  {(todo, n) => (
                    <div class={styles.todoRow}>
                      <input
                        type="checkbox"
                        aria-label={"Todo " + (n() + 1) + " を完了"}
                        checked={todo.done}
                        onChange={(e) => (todo.done = e.currentTarget.checked)}
                      />
                      <input
                        type="text"
                        aria-label={"Todo " + (n() + 1)}
                        value={todo.title}
                        placeholder="やることを入力"
                        onInput={(e) => (todo.title = e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.isComposing) {
                            e.preventDefault();
                            addTodo();
                          }
                        }}
                      />
                      <Voice label={"Todo " + (n() + 1)} />
                      <button
                        type="button"
                        aria-label={"Todo " + (n() + 1) + " を削除"}
                        onClick={() => setTodos((items) => items.filter((t) => t !== todo))}
                      >
                        ×
                      </button>
                    </div>
                  )}
                </For>
                <button type="button" onClick={addTodo}>
                  ＋ Todoを追加
                </button>
              </fieldset>
              {i.id && (
                <dl class={styles.timestamps}>
                  <dt>作成日時</dt>
                  <dd>{timestamp(i.created_at)}</dd>
                  <dt>完了日時</dt>
                  <dd>{i.status === "done" ? timestamp(i.completed_at) : "未完了"}</dd>
                </dl>
              )}
            </>
          )}
          {i.kind === "view" && (
            <>
              <label>
                モード
                <select name="mode" value={i.mode}>
                  {options(modes)}
                </select>
              </label>
              <label>
                クエリ
                <input name="query" value={i.query || ""} />
              </label>
            </>
          )}
          <p role="alert">{error()}</p>
          <div class={bar}>
            {i.id && (
              <button
                type="button"
                onClick={() => mutate("archive", { id: i.id, archived: !i.archived_at })}
              >
                {i.archived_at ? "復元" : "アーカイブ"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                dialog().close();
                setDraft(null);
                setError("");
              }}
            >
              取消
            </button>
            <button class={ui.primary}>保存</button>
          </div>
        </form>
        {i.id && i.kind !== "view" && <Comments itemId={i.id} />}
      </>
    );
  }
  return (
    <div class={styles.app}>
      <aside class={nav() ? styles.expanded : ""}>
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
        <button
          aria-current={tab() === "base" && name() === "アーカイブ" ? "page" : undefined}
          onClick={() => select("アーカイブ", "archived:true")}
        >
          <Icon name="archive" />
          アーカイブ
        </button>
        {["initiative", "project"].map((kind) => (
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
                  aria-current={tab() === "base" && name() === i.title ? "page" : undefined}
                  onClick={() => select(i.title, "under:" + i.id)}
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
          <div class={styles.viewBar}>
            <ViewTabs
              selected={tab()}
              mode={mode()}
              items={[
                { ...base(), key: "base" },
                ...views().map((v) => ({ ...v, key: String(v.id) })),
              ]}
            />
            <Action
              icon="plus"
              label="ビューを保存"
              onClick={() => edit({ kind: "view", mode: mode(), query: query() })}
            />
            <div class={styles.tools}>
              <Popover open={filterOpen()} onOpenChange={setFilterOpen}>
                <PopoverTrigger class={styles.tool} title={query() || "絞り込み"}>
                  <Icon name="filter" />
                  絞り込み{query() && <span class={styles.applied} />}
                </PopoverTrigger>
                <PopoverContent data-view-options="" class={ui.popover} align="end">
                  <PopoverTitle>絞り込み</PopoverTitle>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = String(new FormData(e.currentTarget).get("query") || "").trim();
                      setQuery(q);
                      refresh(q);
                      setFilterOpen(false);
                    }}
                  >
                    <Input
                      aria-label="クエリ"
                      name="query"
                      defaultValue={query()}
                      placeholder="キーワード、タグ、ステータス"
                    />
                    <small>status:todo　tag:UI　under:1</small>
                    <div class={bar}>
                      <Action
                        onClick={() => {
                          setQuery("");
                          refresh("");
                          setFilterOpen(false);
                        }}
                      >
                        クリア
                      </Action>
                      <button class={ui.primary}>適用</button>
                    </div>
                  </form>
                </PopoverContent>
              </Popover>
              <Popover open={settingsOpen()} onOpenChange={setSettingsOpen}>
                <PopoverTrigger class={styles.tool}>
                  <Icon name="settings" />
                  表示
                </PopoverTrigger>
                <PopoverContent data-view-options="" class={ui.popover} align="end">
                  <PopoverTitle>表示モード</PopoverTitle>
                  <SegmentedControl
                    class={ui.modes}
                    aria-label="表示モード"
                    value={mode()}
                    onValueChange={(v) => {
                      if (v) {
                        setMode(v);
                        setSettingsOpen(false);
                      }
                    }}
                  >
                    {Object.keys(modes).map((m) => (
                      <SegmentedControlItem value={m}>
                        <Icon name={m} />
                        {modes[m]}
                      </SegmentedControlItem>
                    ))}
                  </SegmentedControl>
                  {currentView() && (
                    <Action
                      onClick={() => {
                        setSettingsOpen(false);
                        edit({ ...currentView(), mode: mode(), query: query() });
                      }}
                    >
                      ビューを編集
                    </Action>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <TabsPanel value="base">{panel()}</TabsPanel>
          {views().map((v) => (
            <TabsPanel value={String(v.id)}>{panel()}</TabsPanel>
          ))}
        </Tabs>
      </main>
      <dialog aria-label="項目を編集" onClose={() => setDraft(null)}>
        {editor()}
      </dialog>
    </div>
  );
}
render(() => <App />, document.getElementById("app"));
