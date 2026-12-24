import { createSignal } from "solid-js";
import type { Page } from "../../app/pages";
import { navigate } from "../../app/navigation";
import { currentURL } from "../../app/route";
import type { Mode } from "../../generated/bindings";
import type { Sort } from "../issues/sort";
import { modes } from "./names";

export type Preference = {
  key: string;
  title: string;
  mode: Mode;
  query: string;
  status?: string;
  unassigned?: boolean;
  grouped?: boolean;
  details?: boolean;
  sort?: Sort;
};
type Saved = { tabs: Preference[]; first?: string };
export type Personal = NonNullable<ReturnType<typeof personalViews>>;

function read(key: string): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      Array.isArray(saved?.tabs) &&
      saved.tabs.every(
        (v: Preference) =>
          typeof v?.key === "string" &&
          typeof v.title === "string" &&
          typeof v.query === "string" &&
          Object.hasOwn(modes, v.mode),
      )
    )
      return saved;
  } catch {
    /* Use the initial tabs if storage is unavailable. */
  }
  return { tabs: [] };
}

export function personalViews(
  page: Pick<
    Page,
    "screen" | "viewId" | "scopedViewId" | "items" | "current" | "config" | "scopedViews"
  >,
) {
  const url = currentURL();
  const directory = page.screen === "projects" || page.screen === "initiatives";
  const shared = page.scopedViewId
    ? "s" + page.scopedViewId
    : page.viewId
      ? String(page.viewId)
      : "";
  const path = directory ? url.pathname : "/issues";
  if (
    !directory &&
    (page.screen !== "list" ||
      (url.pathname !== path && !shared) ||
      (shared && !/^\/issues(?:\?|$)/.test(url.searchParams.get("base") ?? path)))
  )
    return;
  const group = directory ? "personal." + JSON.stringify([page.config.workspace, path]) : "views";
  const user = page.config.me ?? "";
  const storage = "kifu.views." + JSON.stringify([page.config.workspace, path, user]);
  const saved = read(storage);
  const preset = (key: string, title: string, query = "", status = ""): Preference => ({
    key,
    title,
    query,
    status,
    mode: "list",
  });
  const initial = [preset("base", "すべて", directory ? "" : (page.config.query ?? ""))];
  if (directory) {
    initial.push(preset("active", "進行中", "", "in_progress"));
    if (page.screen === "projects")
      initial.push({ ...preset("none", "目標未設定"), unassigned: true });
    else initial.push(preset("done", "達成済み", "", "done"));
  } else {
    if (user) initial.push(preset("mine", "自分の担当", "assignee:me"));
    initial.push(preset("open", "未完了", "status:open"), preset("done", "完了", "status:done"));
  }
  const custom = saved.tabs.filter((v) => v.key.startsWith("local-"));
  const tabs = [...initial.map((v) => saved.tabs.find((t) => t.key === v.key) ?? v), ...custom];
  const params = url.searchParams;
  const first = (!url.search && saved.first) || "base";
  const key =
    params.get("tab") ||
    (page.screen === "projects" && params.get("initiative") === "none" ? "none" : first);
  const selected = tabs.find((v) => v.key === key) ?? tabs[0];
  const current: Preference = shared
    ? { key: shared, title: page.current.title, query: page.current.query, mode: page.current.mode }
    : { ...selected };
  if (page.screen === "projects" && params.get("initiative") === "none") {
    current.unassigned = true;
    current.query = "";
    current.status = "";
  }
  if (!directory && url.search) {
    current.query = page.current.query;
    current.mode = page.current.mode;
  }
  if (directory && params.has("mode"))
    current.mode = params.get("mode") === "kanban" ? "kanban" : "list";

  const extra = shared ? saved.tabs.find((v) => v.key === shared) : undefined;
  if (extra)
    Object.assign(current, { details: extra.details, sort: extra.sort, grouped: extra.grouped });
  const [value, setValue] = createSignal<Preference>(current);
  const [error, setError] = createSignal("");
  function store(next: Saved) {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setError("");
      return true;
    } catch {
      setError("ブラウザにビューを保存できませんでした。");
      return false;
    }
  }
  function open(v: Preference, replace = false) {
    const search = new URLSearchParams({ tab: v.key, mode: v.mode });
    if (!directory) search.set("q", v.query);
    navigate(path + "?" + search, replace);
  }
  // Only redirect a bare issue listing. Links with explicit filters must stay intact.
  if (!url.search && !directory && !shared) {
    const serverTab =
      page.items.some((i) => i.kind === "view" && !i.archived_at && String(i.id) === first) ||
      page.scopedViews?.some((v) => "s" + v.id === first);
    if (serverTab) queueMicrotask(() => navigate("/views/" + first, true));
    else if (current.mode !== page.current.mode || current.query !== page.current.query)
      queueMicrotask(() => open(current, true));
  }
  function update(change: Partial<Preference>) {
    const next = { ...value(), ...change };
    setValue(next);
    if (shared) {
      const { details, grouped, sort } = next;
      return save({ ...preset(shared, ""), details, grouped, sort });
    }
    // A direct search link is temporary. Do not pin its query when sorting.
    const previous = read(storage).tabs.find((t) => t.key === selected.key) ?? selected;
    return save({ ...previous, ...change });
  }
  function save(v: Preference) {
    const latest = read(storage);
    // Tabs without a manually saved position follow their creation order.
    const index = latest.tabs.findIndex((tab) => tab.key === v.key);
    if (index === -1) latest.tabs.push(v);
    else latest.tabs[index] = v;
    return store(latest);
  }
  function reset() {
    const latest = read(storage);
    if (!store({ first: "base", tabs: latest.tabs.filter((t) => t.key.startsWith("local-")) }))
      return;
    localStorage.removeItem("kifu.tabs." + group + "." + user);
    if (url.search || shared) navigate(path, true);
    else location.reload();
  }
  return {
    group,
    user,
    tabs,
    value,
    update,
    error,
    shared,
    directory,
    first: saved.first ?? "base",
    choose(key: string) {
      const v = tabs.find((t) => t.key === key);
      if (v) open(v);
      else navigate("/views/" + key);
    },
    setFirst() {
      return store({ ...read(storage), first: current.key });
    },
    copy(title: string, duplicate: boolean) {
      const v = {
        ...(duplicate ? value() : preset("", "")),
        title,
        key: "local-" + crypto.randomUUID(),
      };
      if (save(v)) open(v);
    },
    remove() {
      const latest = read(storage);
      if (
        store({
          first: latest.first === current.key ? "base" : latest.first,
          tabs: latest.tabs.filter((t) => t.key !== current.key),
        })
      )
        open(tabs[0], true);
    },
    reset,
    change(change: Partial<Preference>) {
      const next = { ...value(), ...change };
      update(change);
      open(next);
    },
  };
}
