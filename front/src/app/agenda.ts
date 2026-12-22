import { statuses } from "./items";
import { timing, todayColumns, todoProgress } from "../features/dashboard/labels";
import list from "../features/dashboard/Today.module.css";
import { dailyLists, priorities, todayPlan } from "../features/dashboard/priorities";
import { issuePath, summarize } from "../features/dashboard/strategy";
import { today } from "../features/sprints/calendar";
import type { Page } from "./pages";
import type { Item } from "../generated/bindings";

// The day and the saved schedule mode are local to the browser.
export function agenda(
  page: Page,
  preview: HTMLElement,
  signal: AbortSignal,
  activate: () => void,
) {
  try {
    if (
      localStorage.getItem("kifu.dashboard.mode") === "schedule" ||
      localStorage.getItem("kifu.dashboard.density") === "standard"
    )
      return activate();
  } catch {
    // Storage may be disabled.
  }
  const date = today();
  const checkDay = () => {
    if (today() !== date) activate();
  };
  const timer = window.setInterval(checkDay, 30000);
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  window.addEventListener("focus", checkDay, { signal });
  const open = page.items.filter((item) => item.kind === "issue" && !item.archived_at);
  const summaries = summarize(page.items, date);
  const groups = priorities(
    open.map((item) => summaries.get(item.id)!.display),
    date,
  );
  const counts = new Map(page.pending?.map((row) => [row.issue_id, row.count]));
  const pending = (id: number) => counts.get(id) ?? 0;
  const lists = dailyLists(open, groups, date, pending);
  const section = preview.querySelector("section")!;
  section.replaceChildren();
  function group(title: string, items: Item[], reviews = false) {
    if (!items.length) return;
    const heading = document.createElement("h2");
    heading.textContent = title + " · " + items.length + "件";
    const columns = document.createElement("div");
    columns.className = list.columns;
    for (const title of todayColumns(items, reviews)) {
      const cell = document.createElement("span");
      cell.textContent = title;
      columns.append(cell);
    }
    section.append(heading, columns);
    function row(item: Item) {
      const link = document.createElement("a");
      link.href = reviews ? "/reviews?issue=" + item.id : "/issues/" + item.id;
      if (!reviews) link.dataset.start = String(item.id);
      link.className = list.entry;
      function cell(className: string, text: string) {
        const span = document.createElement("span");
        span.className = className;
        span.textContent = text;
        return span;
      }
      const meta = cell(list.meta, "");
      if (!reviews) {
        const status = cell(list.status, "");
        status.append(
          cell("", item.status ? statuses[item.status] : ""),
          cell("", todoProgress(item)),
        );
        meta.append(status);
      }
      if (reviews || item.status !== "done") {
        const detail = cell(list.timing, reviews ? "未確認 " + pending(item.id) + "件" : "");
        if (!reviews) {
          for (const label of timing(item, date)) {
            const part = cell("", label.text);
            if (label.late) part.dataset.late = "true";
            detail.append(part);
          }
        }
        meta.append(detail);
      }
      link.append(
        cell(list.title, item.title),
        cell(list.path, issuePath(item, summaries) || "—"),
        meta,
      );
      return link;
    }
    section.append(...items.slice(0, 20).map(row));
    if (items.length > 20) {
      const more = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "もっと見る";
      more.append(summary);
      more.ontoggle = () => {
        if (more.open && more.childElementCount === 1) {
          for (const item of items.slice(20)) more.append(row(item));
        }
        summary.textContent = more.open ? "折りたたむ" : "もっと見る";
      };
      section.append(more);
    }
  }
  group("今日の予定", todayPlan(groups));
  group(
    "未確認の依頼",
    open.filter((i) => pending(i.id)).sort((a, b) => pending(b.id) - pending(a.id)),
    true,
  );
  group("今日進める候補", lists.candidates);
  group("今日完了したイシュー", lists.completed);
  if (!section.childElementCount) section.textContent = "今日の予定はありません。";
}
