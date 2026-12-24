import type { Personal } from "../features/views/personal";
import { createSignal } from "solid-js";
import { api, message, unwrap } from "../api/client";
import type { Browse, ItemSummary } from "../generated/bindings";
import { nextSort, type Column, type Sort } from "../features/issues/sort";
import { statuses } from "./items";
import type { Page } from "./pages";

export const browse = (body: Browse) => api.POST("/api/browse", { body }).then(unwrap);

export function createListing(page: Page, report: (message: string) => void, personal?: Personal) {
  const overview = page.current.initiativeId;
  const { mode, query } =
    page.screen === "dashboard"
      ? { mode: "dashboard", query: "archived:all" }
      : overview
        ? { mode: "progress", query: "archived:all under:" + overview }
        : page.current;
  const columns = mode === "kanban" ? Object.keys(statuses) : [""];
  const [projectIds, setProjectIds] = createSignal(page.projectIds ?? []);
  const [issues, setIssues] = createSignal(page.items.filter((i) => i.kind === "issue"));
  const [next, setNext] = createSignal<Record<string, number>>(page.next ?? {});
  const initial = page.screen === "list" && mode === "list" ? personal?.value().sort : undefined;
  const [sort, setSort] = createSignal<Sort | undefined>(initial);
  const [loading, setLoading] = createSignal(new Set<string>());
  const [failed, setFailed] = createSignal(new Set<string>());
  const [refreshing, setRefreshing] = createSignal(false);
  let revision = 0;
  const size = (column: string) =>
    column ? issues().filter((i) => i.status === column).length : issues().length;
  const request = (status: string, offset: number, limit?: number, order?: Sort) =>
    browse({
      scope: page.current.scope,
      mode,
      query,
      status,
      offset,
      limit,
      sort: order?.column,
      desc: order?.direction === "descending",
    });

  // A refresh replaces only the loaded range. Do not collapse a long list on focus or save.
  async function refresh(reset = false, order?: Sort) {
    const current = ++revision;
    setRefreshing(true);
    setLoading(new Set<string>());
    setFailed(new Set<string>());
    try {
      const pages = await Promise.all(
        columns.map(async (column) => {
          const target = reset ? 0 : size(column);
          const complete = !next()[column];
          const limit = target + (complete ? (column ? 15 : 40) : 0);
          const rows: ItemSummary[] = [];
          let result;
          do {
            result = await request(
              column,
              rows.length,
              target ? Math.min(200, limit - rows.length) : undefined,
              reset ? order : sort(),
            );
            rows.push(...result.items);
          } while (current === revision && result.next && rows.length < target);
          return { column, rows, projectIds: result.project_ids, next: result.next };
        }),
      );
      if (current !== revision) return;
      if (overview) setProjectIds(pages[0].projectIds ?? []);
      const rows = pages.flatMap((p) => p.rows);
      if (JSON.stringify(rows) !== JSON.stringify(issues())) setIssues(rows);
      setNext(Object.fromEntries(pages.map((p) => [p.column, p.next ?? 0])));
      if (reset) setSort(order);
      report("");
      return true;
    } catch (e) {
      if (current === revision) {
        // Do not retry a failed reconciliation on every observer notification.
        setFailed(new Set(columns));
        report(message(e));
      }
    } finally {
      if (current === revision) setRefreshing(false);
    }
  }

  async function more(column: string) {
    const expected = next()[column];
    if (!expected || refreshing() || loading().has(column)) return;
    const current = revision;
    setLoading((old) => new Set(old).add(column));
    try {
      const result = await request(column, size(column), undefined, sort());
      if (current !== revision) return;
      // An intervening edit can move the boundary. Reconcile rather than skip or repeat a row.
      const loaded = new Set(issues().map((i) => i.id));
      if (result.items[0]?.id !== expected || result.items.some((i) => loaded.has(i.id))) {
        await refresh();
        return;
      }
      setIssues((old) => [...old, ...result.items]);
      setNext((old) => ({ ...old, [column]: result.next ?? 0 }));
      setFailed((old) => new Set([...old].filter((value) => value !== column)));
    } catch {
      if (current === revision) setFailed((old) => new Set(old).add(column));
    } finally {
      if (current === revision)
        setLoading((old) => new Set([...old].filter((value) => value !== column)));
    }
  }
  if (initial) void refresh(true, initial);
  return {
    refreshing,
    issues,
    projectIds,
    sort,
    sortBy: async (column: Column) => {
      const order = nextSort(sort(), column);
      const ok = await refresh(true, order);
      if (ok) personal?.update({ sort: order });
      return ok;
    },
    refresh,
    paging: {
      next: (column: string) => next()[column],
      more,
      busy: (column: string) => refreshing() || loading().has(column),
      failed: (column: string) => failed().has(column),
    },
    hasMore: () => Object.values(next()).some(Boolean),
  };
}
export type Paging = ReturnType<typeof createListing>["paging"];
