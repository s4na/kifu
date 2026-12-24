import { browserURL, currentURL, pagesDemo } from "./route";
import { personalViews } from "../features/views/personal";
import { scopeLabel } from "../features/views/scoped";
import { navigate } from "./navigation";
import { browse, createListing } from "./listing";
import { projectProgress } from "../features/initiatives/progress";
import { createMemo, createSignal, onCleanup } from "solid-js";
import {
  type Extraction,
  api,
  message,
  ConflictError,
  loadItem,
  save,
  unwrap,
} from "../api/client";
import type {
  Item,
  Reorder,
  Kind,
  Mode,
  Archive,
  SaveItem,
  ScopedView,
} from "../generated/bindings";
import { watchReload } from "../api/reload";
import { changeListing, leave, itemURL, viewURL, withReturn, type Page } from "./pages";
export type Draft = (
  | Item
  | (Partial<Item> & Pick<Item, "kind"> & { id?: never; version?: never })
) & { scopedView?: ScopedView };
export type Workspace = ReturnType<typeof createWorkspace>;
export function createWorkspace(page: Page) {
  const dashboard = page.screen === "dashboard";
  const [error, setError] = createSignal("");
  const [navigation, setNavigation] = createSignal(page.items.filter((i) => i.kind !== "issue"));
  const directory = page.screen === "initiatives" || page.screen === "projects";
  const [progress, setProgress] = createSignal(page.progress);
  const directoryProgress = createMemo(() => new Map(progress()?.map((row) => [row.id, row])));
  const personal = personalViews(page);
  const listing = createListing(page, setError, personal);
  const all = createMemo(() => [...navigation(), ...listing.issues()]);
  const issueTitles = createMemo(
    () =>
      new Map(
        all()
          .filter((i) => i.kind === "issue")
          .map((i) => [i.id, i.title]),
      ),
  );
  const mode = () => page.current.mode,
    query = () => page.current.query;
  const displayKey = "kifu.details." + mode();
  const [showDetails, setDetails] = createSignal(false);
  try {
    setDetails(personal?.value().details ?? localStorage.getItem(displayKey) === "true");
  } catch {
    // Use the compact layout when preferences are unavailable.
  }
  function changeDetails(value: boolean) {
    setDetails(value);
    if (personal) {
      personal.update({ details: value });
      return;
    }
    try {
      localStorage.setItem(displayKey, String(value));
    } catch {
      // Keep the choice for this page.
    }
  }
  const setMode = (v: Mode) =>
    personal && !personal.shared
      ? personal.change({ mode: v })
      : page.screen === "list"
        ? changeListing("mode", v)
        : navigate("/issues?mode=" + v);
  const setQuery = (q: string) =>
    personal && !personal.shared ? personal.change({ query: q }) : changeListing("q", q);
  const name = () => page.current.title;
  const [config, setConfig] = createSignal(page.config);
  async function refreshConfig() {
    const updated = await api.GET("/api/config").then(unwrap);
    if (
      updated.me !== page.config.me ||
      updated.read_only !== page.config.read_only ||
      updated.workspace !== page.config.workspace
    ) {
      location.reload();
      return;
    }
    setConfig(updated);
  }
  const [draft, setDraft] = createSignal<Draft | null>(null);
  const [nav, setNav] = createSignal(false);
  const [sharedViews, setSharedViews] = createSignal(
    page.items.filter((i) => i.kind === "view" && !i.archived_at),
  );
  const [scopedViews, setScopedViews] = createSignal(page.scopedViews ?? []);
  const serverViews = createMemo(() => [
    ...sharedViews(),
    ...scopedViews().map((v) => ({
      id: "s" + v.id,
      title: scopeLabel(config(), v.team_id) + " · " + v.title,
      mode: v.mode,
    })),
  ]);
  const views = createMemo(() => [
    ...(personal?.tabs.filter((t) => t.key !== "base").map((t) => ({ ...t, id: t.key })) ?? []),
    ...serverViews(),
  ]);
  const tab = () =>
    page.scopedViewId
      ? "s" + page.scopedViewId
      : page.viewId
        ? String(page.viewId)
        : (personal?.value().key ?? "base");
  const base = createMemo(() => {
    const row = navigation().find((i) => i.kind + ":" + i.id === page.base.scope);
    return row ? { ...page.base, title: row.title } : page.base;
  });
  const initiativeId = () => (tab() === "base" ? base().initiativeId : undefined);
  const projects = createMemo(() => {
    const id = initiativeId();
    if (!id) return [];
    const positions = new Map(listing.projectIds().map((key, index) => [key, index]));
    return projectProgress(all(), id).sort(
      (a, b) =>
        (positions.get(a.project.id) ?? Infinity) - (positions.get(b.project.id) ?? Infinity),
    );
  });
  const currentView = () => sharedViews().find((v) => v.id === page.viewId);
  const currentScopedView = () => scopedViews().find((v) => v.id === page.scopedViewId);
  const [reviewScope, setReviewScope] = createSignal<number>();
  const [reviewHistory, setReviewHistory] = createSignal(false);
  const [reviewId, setReviewId] = createSignal<number>();
  const [pending, setPending] = createSignal(
    new Map((page.pending ?? []).map((row) => [row.issue_id, row.count])),
  );
  let reviewDialog: HTMLDialogElement;
  function openReviews(issueId = 0, history = false, id?: number) {
    setReviewHistory(history);
    if (page.screen === "reviews" || page.screen === "activity") {
      const path = id ? "/reviews/" + id : history ? "/reviews/history" : "/reviews";
      navigate(path + (issueId ? "?issue=" + issueId : ""));
      return;
    }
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
  if (!page.pending) refreshReviews();
  const [commentTarget, setCommentTarget] = createSignal<number | undefined>(
    Number(new URLSearchParams(currentURL().search).get("comment")) || undefined,
  );
  let revision = 0;
  let editor: HTMLDialogElement;
  function bindEditor(element: HTMLDialogElement) {
    editor = element;
  }
  let refreshOnClose = false;
  function editorClosed() {
    setCommentTarget(undefined);
    setDraft(null);
    if (refreshOnClose) {
      refreshOnClose = false;
      refresh();
    }
  }
  function closeEditor() {
    if (page.screen === "editor") {
      leave();
      return;
    }
    editor.close();
    setDraft(null);
    setError("");
  }
  async function refresh() {
    await reconcile(false);
  }
  async function reconcile(background: boolean) {
    const current = ++revision;
    const overview = initiativeId();

    try {
      const [nav, scoped, listed] = await Promise.all([
        directory
          ? browse({ mode: "directory" })
          : browse({
              mode: "navigation",
              query: query() === "archived:true" ? "archived:all" : "",
            }),
        page.config.me && !dashboard && page.screen !== "editor"
          ? api.POST("/api/scoped-views", { body: {} }).then(unwrap)
          : scopedViews(),
        page.screen === "list" || dashboard ? listing.refresh() : true,
      ]);
      if (current !== revision) return;
      if (background && blocked()) return;
      if (directory) setProgress(nav.progress);
      const a = nav.items;
      const next = a.filter((i) => i.kind === "view" && !i.archived_at);
      const previous = currentView();
      if (JSON.stringify(next) !== JSON.stringify(sharedViews())) setSharedViews(next);
      const previousScoped = currentScopedView();
      if (JSON.stringify(scoped) !== JSON.stringify(scopedViews())) setScopedViews(scoped);
      if (JSON.stringify(a) !== JSON.stringify(navigation())) setNavigation(a);
      if (page.screen === "editor") return true;
      if (
        page.screen === "list" &&
        ((page.current.scope?.startsWith("project:") &&
          !a.some((i) => "project:" + i.id === page.current.scope && !i.archived_at)) ||
          (overview && !a.some((i) => i.id === overview && !i.archived_at)) ||
          (page.viewId && !next.some((i) => i.id === page.viewId)) ||
          (page.scopedViewId && !scoped.some((v) => v.id === page.scopedViewId)))
      ) {
        location.replace(browserURL("/issues"));
        return;
      }
      if (!listed) return;
      if (
        (previous &&
          JSON.stringify(next.find((i) => i.id === previous.id)) !== JSON.stringify(previous)) ||
        (previousScoped && currentScopedView()?.version !== previousScoped.version)
      )
        location.reload();
      return true;
    } catch (e) {
      if (current === revision) setError(message(e));
    }
  }
  function openInitiative(row: Item) {
    navigate("/initiatives/" + row.id);
  }
  function select(title: string, q: string, m: Mode = "list") {
    const project = /^under:(\d+)$/.exec(q);
    if (project && title !== "検索結果") {
      navigate("/projects/" + project[1]);
      return;
    }
    navigate("/issues?" + new URLSearchParams({ q, mode: m }));
  }
  function switchTab(value: string) {
    if (value === tab()) return;
    if (personal) return personal.choose(value);
    navigate(viewURL(value));
  }
  let editRequest = 0;
  // Each subscriber acknowledges its own snapshot. A busy editor or failed
  // request can catch up later without re-fetching the entire listing.
  let latest = page.dataVersion;
  const listeners = new Set<() => void>();
  function onDataChange(update: () => Promise<boolean | undefined>) {
    let seen = page.dataVersion;
    let running = false;
    function check() {
      if (running || latest === seen) return;
      const target = latest;
      running = true;
      void update()
        .then((ok) => {
          if (ok) seen = target;
        })
        .catch(() => {
          // Retry on the next poll.
        })
        .finally(() => {
          running = false;
        });
    }
    listeners.add(check);
    onCleanup(() => listeners.delete(check));
  }
  function blocked() {
    return (
      editor?.open ||
      reviewDialog?.open ||
      reordering() ||
      listing.refreshing() ||
      window.getSelection()?.type === "Range" ||
      !!document.querySelector("[data-view-options] input, [data-dragging]")
    );
  }
  if (!pagesDemo) {
    onDataChange(async () => {
      if (blocked()) return;
      return reconcile(true);
    });
    onDataChange(async () => {
      if (reviewDialog?.open) return;
      await refreshReviews();
      return true;
    });
    watchReload((version) => {
      latest = version;
      for (const check of listeners) check();
    });
  }
  function focus() {
    if (!reviewDialog?.open) refreshReviews();
    if ((page.screen === "list" || dashboard || directory) && !editor?.open) refresh();
  }
  function show(e: PageTransitionEvent) {
    if (e.persisted) location.reload();
  }
  window.addEventListener("focus", focus);
  window.addEventListener("pageshow", show);
  onCleanup(() => {
    ++revision;
    ++editRequest;
    window.removeEventListener("focus", focus);
    window.removeEventListener("pageshow", show);
  });
  async function editById(id: number, comment?: number, signal?: AbortSignal) {
    const request = ++editRequest;
    try {
      const item = await loadItem(id, signal);
      if (request === editRequest && !signal?.aborted) showEditor(item, comment);
    } catch (e) {
      if (request === editRequest && !signal?.aborted) throw e;
    }
  }
  function edit(item: Draft, comment?: number) {
    if (item.id && item.kind !== "view" && (page.screen === "list" || dashboard)) {
      void editById(item.id, comment).catch((e) => setError(message(e)));
      return;
    }
    ++editRequest;
    showEditor(item, comment);
  }
  function showEditor(item: Draft, comment?: number) {
    if (page.screen !== "list" && !dashboard) {
      navigate(withReturn(itemURL(item) + (comment ? "?comment=" + comment : "")));
      return;
    }
    setCommentTarget(comment);

    setError("");
    setDraft({ ...item });
    editor.showModal();
  }
  async function handleWriteError(e: unknown) {
    if (e instanceof ConflictError) {
      if (editor?.open || page.screen === "editor") {
        refreshOnClose = true;
        setError(
          "他の操作で更新されたため、保存できませんでした。変更内容をコピーし、「閉じる」を押してから開き直してください。",
        );
        return;
      }
      await refresh();
      setError("他の操作で更新されたため、変更できませんでした。最新の内容を確認してください。");
      return;
    }
    setError(message(e));
  }
  async function mutate(
    ...[path, data, extraction]: ["save", SaveItem, Extraction?] | ["archive", Archive]
  ) {
    try {
      const saved =
        path === "save"
          ? await save(data, extraction)
          : await api.POST("/api/archive", { body: data }).then(unwrap);
      if ("kind" in saved && saved.kind === "view") {
        if (page.screen === "editor") return saved;
        location.replace(browserURL("/views/" + saved.id));
        return true;
      }
      if (page.screen === "editor") {
        // The detail editor clears its dirty state before navigating.
        return true;
      }
      editor.close();
      setDraft(null);
      await refresh();
      return true;
    } catch (e) {
      await handleWriteError(e);
      return false;
    }
  }
  const [reordering, setReordering] = createSignal(false);
  async function reorder(body: Reorder) {
    if (reordering()) return;
    setReordering(true);
    try {
      await api.POST("/api/reorder", { body }).then(unwrap);
      if (page.screen === "editor") {
        setNavigation((await browse({ mode: "navigation" })).items);
      } else await refresh();
    } catch (e) {
      await handleWriteError(e);
    } finally {
      setReordering(false);
    }
  }
  const active = (kind: Kind) => all().filter((x) => x.kind === kind && !x.archived_at);

  return {
    personal,
    dashboard,
    onDataChange,
    reorder,
    orderScope: page.current.scope,
    reordering,
    showDetails,
    changeDetails,
    issueTitles,
    initiativeId,
    projects,
    directoryProgress,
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
    issues: listing.issues,
    sort: listing.sort,
    sortBy: listing.sortBy,
    hasMore: listing.hasMore,
    paging: listing.paging,
    mode,
    setMode,
    query,
    setQuery,
    config,
    refreshConfig,
    nav,
    setNav,
    name,
    error,
    handleWriteError,
    edit,
    editById,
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
    serverViews,
    viewTitles: () => [...sharedViews(), ...scopedViews()].map((v) => v.title),
    currentView,
    currentScopedView,
    switchTab,
  };
}
