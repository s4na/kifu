import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control";
import { Input } from "@ui-sdk/solid/input";
import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import "./style.css";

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
  Object.entries(obj).map(([value, name]) => (
    <option value={value}>{name}</option>
  ));
async function api(path, body) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) throw Error(await res.text());
  return res.json();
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
  let revision = 0;
  const dialog = () => document.querySelector("dialog");
  async function refresh() {
    const current = ++revision;
    try {
      const [a, i] = await Promise.all([
        api("list", { query: "archived:all" }),
        api("list", { kind: "issue", query: query() }),
      ]);
      if (current === revision) {
        setAll(a);
        setIssues(i);
        setError("");
      }
    } catch (e) {
      setError(e.message);
    }
  }
  function select(title, q, m = "list") {
    setName(title);
    setQuery(q);
    setMode(m);
    refresh();
  }
  api("config")
    .then((c) => {
      setConfig(c);
      select("すべてのイシュー", c.query);
    })
    .catch((e) => setError(e.message));
  window.addEventListener("focus", () => {
    if (!dialog().open) refresh();
  });
  function edit(item) {
    setError("");
    setDraft({ ...item });
    dialog().showModal();
  }
  async function mutate(path, data) {
    try {
      await api(path, data);
      dialog().close();
      setDraft(null);
      await refresh();
    } catch (e) {
      setError(e.message);
    }
  }
  function save(e) {
    e.preventDefault();
    const { tags, parent_id, ...data } = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    mutate("save", {
      ...draft(),
      ...data,
      ...(typeof tags === "string" && {
        tags: tags.split(/[\s,、，]+/u).filter(Boolean),
      }),
      ...(parent_id && { parent_id: Number(parent_id) }),
    });
  }
  const active = (kind) =>
    all().filter((x) => x.kind === kind && !x.archived_at);
  const card = (i, depth = 0) => (
    <article style={{ "margin-left": depth * 20 + "px" }}>
      <button class="title" onClick={() => edit(i)}>
        <small>#{i.id}</small> {i.title}
      </button>
      <div class="metadata">
        {i.tags?.map((tag) => (
          <button
            class="tag"
            aria-label={"タグで絞り込み " + tag}
            onClick={() => select("#" + tag, "tag:" + tag, mode())}
          >
            #{tag}
          </button>
        ))}
        <small>{i.due}</small>
      </div>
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
    if (!rows.length) return <p>該当するイシューはありません。</p>;
    if (mode() === "list")
      return tree(rows).map(({ item, depth }) => card(item, depth));
    const kanban = mode() === "kanban";
    const keys = kanban
      ? Object.keys(statuses)
      : [...new Set(rows.map((i) => i.due || "期限なし"))].sort();
    return (
      <div class={mode()}>
        {keys.map((key) => {
          const group = rows.filter(
            (i) => (kanban ? i.status : i.due || "期限なし") === key,
          );
          return (
            <section>
              <h3>
                {statuses[key] || key} · {group.length}
              </h3>
              {group.map((i) => card(i))}
            </section>
          );
        })}
      </div>
    );
  }
  function editor() {
    const i = draft();
    if (!i) return null;
    const parents =
      i.kind === "project" ? ["initiative"] : ["project", "issue"];
    return (
      <form onSubmit={save}>
        <h2>
          {kinds[i.kind]}
          {i.id ? " #" + i.id : "を追加"}
        </h2>
        <label>
          タイトル
          <input name="title" required value={i.title || ""} />
        </label>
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
        <div class="bar">
          {i.id && (
            <button
              type="button"
              onClick={() =>
                mutate("archive", { id: i.id, archived: !i.archived_at })
              }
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
          <button class="primary">保存</button>
        </div>
      </form>
    );
  }
  return (
    <>
      <aside>
        <h1>
          棋譜 <small>{config().mode}</small>
        </h1>
        <button onClick={() => select("すべてのイシュー", config().query)}>
          すべてのイシュー
        </button>
        <button onClick={() => select("アーカイブ", "archived:true")}>
          アーカイブ
        </button>
        {["view", "initiative", "project"].map((kind) => (
          <section>
            <h3>
              {kinds[kind]}{" "}
              <button
                aria-label={kinds[kind] + "を追加"}
                onClick={() =>
                  edit(
                    kind === "view"
                      ? { kind, mode: mode(), query: query() }
                      : { kind },
                  )
                }
              >
                ＋
              </button>
            </h3>
            {active(kind).map((i) => (
              <div class="bar">
                <button
                  class="title"
                  aria-current={name() === i.title ? "page" : undefined}
                  onClick={() =>
                    select(
                      i.title,
                      i.kind === "view" ? i.query || "" : "under:" + i.id,
                      i.mode,
                    )
                  }
                >
                  {i.title}
                </button>
                <button
                  aria-label={i.title + " を編集"}
                  onClick={() => edit(i)}
                >
                  …
                </button>
              </div>
            ))}
          </section>
        ))}
      </aside>
      <main>
        <div class="bar">
          <h2>{name()}</h2>
          <button
            class="primary"
            onClick={() =>
              edit({
                kind: "issue",
                parent_id:
                  active("project").find((p) => query() === "under:" + p.id)
                    ?.id || 0,
              })
            }
          >
            ＋ イシュー
          </button>
        </div>
        <div class="bar">
          <SegmentedControl
            class="modes"
            aria-label="表示モード"
            value={mode()}
            onValueChange={(v) => v && setMode(v)}
          >
            {Object.keys(modes).map((m) => (
              <SegmentedControlItem value={m}>{modes[m]}</SegmentedControlItem>
            ))}
          </SegmentedControl>
          <button
            onClick={() => edit({ kind: "view", mode: mode(), query: query() })}
          >
            ビューを保存
          </button>
        </div>
        <form
          class="bar"
          onSubmit={(e) => {
            e.preventDefault();
            refresh();
          }}
        >
          <Input
            aria-label="クエリ"
            placeholder="キーワード  status:todo  tag:UI  under:1"
            value={query()}
            onValueChange={(v) => setQuery(v)}
          />
          <button>絞り込み</button>
        </form>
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
      </main>
      <dialog aria-label="項目を編集">{editor()}</dialog>
    </>
  );
}
render(() => <App />, document.getElementById("app"));
