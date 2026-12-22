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
    section.append(heading);
    function row(item: Item) {
      const link = document.createElement("a");
      link.href = reviews ? "/reviews?issue=" + item.id : "/issues/" + item.id;
      if (!reviews) link.dataset.start = String(item.id);
      const label = document.createElement("span");
      label.textContent = item.title;
      const path = issuePath(item, summaries);
      if (path) {
        const context = document.createElement("small");
        context.textContent = " · " + path;
        label.append(context);
      }
      const detail = document.createElement("small");
      detail.textContent = reviews ? "未確認 " + pending(item.id) + "件" : (item.due ?? "");
      link.append(label, detail);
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
