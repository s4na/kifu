import { currentURL } from "./route";
import { navigate } from "./navigation";
import type {
  Config,
  IssueProgress,
  Overview,
  Mode,
  PendingCount,
  ScopedView,
} from "../generated/bindings";
import type { Draft } from "./workspace";

type Section = { scope: string; title: string; mode: Mode; query: string; initiativeId?: number };
export type Page = Overview & {
  screen:
    | "initiatives"
    | "projects"
    | "dashboard"
    | "list"
    | "editor"
    | "reviews"
    | "work"
    | "chat"
    | "activity"
    | "search"
    | "settings"
    | "members"
    | "calendars";
  dataVersion?: string;
  config: Config;
  progress?: IssueProgress[];
  projectIds?: number[];
  next?: Record<string, number>;
  pending?: PendingCount[];
  base: Section;
  current: Section;
  viewId?: number;
  scopedViewId?: number;
  scopedViews?: ScopedView[];
  editor?: Draft;
  reviewId?: number;
};
export const here = () => currentURL().pathname + currentURL().search;
export function backTo(value: string | null) {
  if (
    value &&
    /^\/(?:initiatives|projects|issues(?:\/(?:new|\d+))?|archive|views\/s\d+|(?:projects|initiatives|views)\/(?:new|\d+(?:\/edit)?)|work|chat|activity|settings(?:\/sprints)?|members|calendars|search|reviews(?:\/history|\/\d+)?)?(?:\?[^#]*)?$/.test(
      value,
    )
  )
    return value;
  return "/issues";
}
export function leave() {
  navigate(backTo(new URLSearchParams(currentURL().search).get("from")), true);
}
export function withReturn(path: string) {
  const url = new URL(path, location.origin);
  if (here() !== "/issues") url.searchParams.set("from", here());
  return url.pathname + url.search;
}
export function itemURL(item: Draft) {
  const suffix = item.id && item.kind !== "issue" ? "/edit" : "";
  return "/" + item.kind + "s/" + (item.id ?? "new") + suffix;
}
export function viewURL(id: string) {
  const base = currentURL().pathname.startsWith("/views/")
    ? backTo(new URLSearchParams(currentURL().search).get("base"))
    : here();
  if (id === "base") return base;
  return (
    "/views/" + id + (base === "/" || base === "/issues" ? "" : "?base=" + encodeURIComponent(base))
  );
}
export function changeListing(key: "q" | "mode", value: string) {
  const url = currentURL();
  url.searchParams.set(key, value);
  navigate(url);
}
