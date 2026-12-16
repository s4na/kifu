import { statuses } from "./items";
import { nextSort, sortedIssues, type Column, type Sort } from "../features/issues/sort";
import { projectProgress } from "../features/initiatives/progress";
import { createMemo, createSignal } from "solid-js";
import { api, message, ConflictError, save, unwrap } from "../api/client";
import type { Config, Item, Kind, Mode, Archive, SaveItem } from "../generated/bindings";
import { watchReload } from "../api/reload";
type Page = Pick<Item, "title" | "mode" | "query"> & { initiativeId?: number };
type ItemIdentity = Pick<Item, "id" | "version"> | { id?: never; version?: never };
export type Draft = Partial<Item> & Pick<Item, "kind"> & ItemIdentity;
export type Workspace = ReturnType<typeof createWorkspace>;
export function createWorkspace() {
  const [all, setAll] = createSignal<Item[]>([]),
    [rows, setIssues] = createSignal<Item[]>([]);
  const [mode, setMode] = createSignal<Mode>("list"),
    [query, setQuery] = createSignal("");
  const [sort, setSort] = createSignal<Sort>();
  const issues = createMemo(() => {
    const order = sort();
    return mode() === "list" && order ? sortedIssues(rows(), order, Object.keys(statuses)) : rows();
  });
  const [name, setName] = createSignal("すべてのイシュー"),
    [error, setError] = createSignal("");
  const [config, setConfig] = createSignal<Config>({ mode: "", query: "", review_platforms: [] }),
    [draft, setDraft] = createSignal<Draft | null>(null);
  const [nav, setNav] = createSignal(false);
  const [views, setViews] = createSignal<Item[]>([]);
  const [tab, setTab] = createSignal("base");
  const [base, setBase] = createSignal<Page>({
    title: "すべてのイシュー",
    query: "",
    mode: "list",
  });
  const initiativeId = () => (tab() === "base" ? base().initiativeId : undefined);
  const projects = createMemo(() => {
    const id = initiativeId();
    return id ? projectProgress(all(), id) : [];
  });
  const currentView = () => views().find((v) => String(v.id) === tab());
  const [reviewScope, setReviewScope] = createSignal<number>();
  const [reviewHistory, setReviewHistory] = createSignal(false);
  const [reviewId, setReviewId] = createSignal<number>();
  const [pending, setPending] = createSignal(new Map<number, number>());
  let reviewDialog: HTMLDialogElement;
  function openReviews(issueId = 0, history = false, id?: number) {
    setReviewHistory(history);
    setReviewId(id);
    setNav(false);
    setReviewScope(issueId);
    reviewDialog.showModal();
  }
  let countRequest = 0;
  async function refreshReviews() {
    const request = ++countRequest;
    try {
      const result = await api.GET("/api/reviews/counts").then(unwrap);
      if (request === countRequest) setPending(new Map(result.map((r) => [r.issue_id, r.count])));
    } catch (e) {
      setError(message(e));
    }
  }
  refreshReviews();
  let linkedIssue = new URL(location.href).searchParams.get("issue");
  const [commentTarget, setCommentTarget] = createSignal<number>();
  function address(id?: number) {
    const url = new URL(location.href);
    if (id) url.searchParams.set("issue", String(id));
    else url.searchParams.delete("issue");
    history.replaceState(history.state, "", url);
  }
  let revision = 0;
  let editor: HTMLDialogElement;
  function bindEditor(element: HTMLDialogElement) {
    editor = element;
  }
  let refreshOnClose = false;
  function editorClosed() {
    address();
    setCommentTarget(undefined);
    setDraft(null);
    if (refreshOnClose) {
      refreshOnClose = false;
      refresh();
    }
  }
  function closeEditor() {
    editor.close();
    setDraft(null);
    setError("");
  }
  async function refresh(filter = query(), overview = initiativeId()): Promise<void> {
    const current = ++revision;
    try {
      const [a, i] = await Promise.all([
        api.POST("/api/list", { body: { query: "archived:all" } }).then(unwrap),
        overview
          ? []
          : api.POST("/api/list", { body: { kind: "issue", query: filter } }).then(unwrap),
      ]);
      if (current === revision) {
        const next = a.filter((i) => i.kind === "view" && !i.archived_at);
        const previous = currentView();
        if (JSON.stringify(next) !== JSON.stringify(views())) setViews(next);
        setAll(a);
        if (overview) {
          const parent = a.find(
            (row) => row.id === overview && row.kind === "initiative" && !row.archived_at,
          );
          if (!parent) return select("すべてのイシュー", config().query);
          if (parent.title !== base().title) {
            setBase({ ...base(), title: parent.title });
            setName(parent.title);
          }
        }
        const selected = next.find((v) => String(v.id) === tab());
        if (tab() !== "base" && !selected) return switchTab("base");
        if (selected && previous && JSON.stringify(selected) !== JSON.stringify(previous))
          return switchTab(tab(), selected);
        setIssues(i);
        setError("");
        if (linkedIssue !== null) {
          const id = linkedIssue;
          linkedIssue = null;
          const target = a.find((row) => row.kind === "issue" && String(row.id) === id);
          if (target && !editor.open) edit(target);
          else if (!target) {
            address();
            setError("リンク先のイシューが見つかりません。");
          }
        }
      }
    } catch (e) {
      setError(message(e));
    }
  }
  function openInitiative(row: Item) {
    setNav(false);
    const page: Page = { title: row.title, mode: "list", initiativeId: row.id };
    setBase(page);
    switchTab("base", page);
  }
  function select(title: string, q: string, m: Mode = "list") {
    setNav(false);
    const page = { title, query: q, mode: m };
    setBase(page);
    switchTab("base", page);
  }
  function switchTab(
    value: string,
    view: Page | undefined = value === "base"
      ? base()
      : views().find((v) => String(v.id) === value),
  ) {
    if (!view) return;
    setSort(undefined);
    setTab(value);
    setName(view.title);
    setQuery(view.query || "");
    setMode(view.mode ?? "list");
    setIssues([]);
    return refresh(view.query || "", view.initiativeId ?? 0);
  }
  api
    .GET("/api/config")
    .then(unwrap)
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
              view: { initiativeId: initiativeId(), title: name(), query: query(), mode: mode() },
            },
          },
          "",
        );
      });
    })
    .catch((e) => setError(message(e)));
  window.addEventListener("focus", () => {
    if (!reviewDialog.open) refreshReviews();
    if (!editor.open) refresh();
  });
  function edit(item: Draft, comment?: number) {
    setCommentTarget(comment);
    if (item.kind === "issue" && item.id) address(item.id);
    setError("");
    setDraft({ ...item });
    editor.showModal();
  }
  async function handleWriteError(e: unknown) {
    if (e instanceof ConflictError) {
      if (editor.open) {
        refreshOnClose = true;
        setError(
          "他の操作で更新されたため、保存できませんでした。変更内容をコピーし、「キャンセル」で閉じてから開き直してください。",
        );
        return;
      }
      await refresh();
      setError("他の操作で更新されたため、変更できませんでした。最新の内容を確認してください。");
      return;
    }
    setError(message(e));
  }
  async function mutate(...[path, data]: ["save", SaveItem] | ["archive", Archive]) {
    try {
      const saved =
        path === "save"
          ? await save(data)
          : await api.POST("/api/archive", { body: data }).then(unwrap);
      editor.close();
      setDraft(null);
      await refresh();
      if ("kind" in saved && saved.kind === "view") await switchTab(String(saved.id), saved);
      return true;
    } catch (e) {
      await handleWriteError(e);
      return false;
    }
  }
  const active = (kind: Kind) => all().filter((x) => x.kind === kind && !x.archived_at);

  return {
    initiativeId,
    projects,
    openInitiative,
    reviewScope,
    reviewHistory,
    reviewId,
    refreshReviews,
    openReviews,
    pending: (id?: number) =>
      id ? (pending().get(id) ?? 0) : [...pending().values()].reduce((sum, n) => sum + n, 0),
    bindReviews: (el: HTMLDialogElement) => {
      reviewDialog = el;
    },
    closeReviews: () => reviewDialog.close(),
    reviewsClosed: () => {
      setReviewScope(undefined);
      refreshReviews();
    },
    active,
    all,
    issues,
    sort,
    sortBy: (column: Column) => setSort((current) => nextSort(current, column)),
    mode,
    setMode,
    query,
    setQuery,
    config,
    nav,
    setNav,
    name,
    error,
    handleWriteError,
    edit,
    draft,
    editorClosed,
    commentTarget,
    bindEditor,
    closeEditor,
    mutate,
    refresh,
    select,
    tab,
    base,
    views,
    currentView,
    switchTab,
  };
}
