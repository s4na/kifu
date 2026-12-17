// GitHub Pages serves one document. Keep the application's paths and
// query strings intact inside a single parameter across reloads.
export const pagesDemo = import.meta.env.MODE === "pages";
export function currentURL(href = location.href) {
  const url = new URL(href);
  if (!pagesDemo) return url;
  const path = url.searchParams.get("p") || "/";
  const route = new URL(path, url.origin);
  return route.origin === url.origin ? route : new URL("/", url.origin);
}

export function browserURL(path: string | URL) {
  if (!pagesDemo) return String(path);
  const route = new URL(path, location.origin);
  if (route.origin !== location.origin || route.pathname === location.pathname) return route.href;
  const url = new URL(location.pathname, location.origin);
  if (route.pathname !== "/" || route.search)
    url.searchParams.set("p", route.pathname + route.search);
  url.hash = route.hash;
  return url.href;
}
