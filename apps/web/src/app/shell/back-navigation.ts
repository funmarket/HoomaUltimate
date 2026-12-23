import { canPopAppHistory } from "@hooma/frontend/shell";

// Router-owned presentation policy. Deep links have no guaranteed app history,
// so their fallback must be a registered HOOMA route, never an external page.
const primary = new Set(["/", "/telegram", "/play", "/watch", "/hooma", "/athletes"]);
const normalPath = (path: string) => path.replace(/\/+$/, "") || "/";

function profileSubview(path: string, query: URLSearchParams) {
  return path === "/profile" && (query.get("edit") === "1" || query.get("view") === "passport");
}

export function showShellBack(pathname: string): boolean {
  const path = normalPath(pathname);
  // Profile edit/passport and Driver registration also use the canonical top control.
  return !primary.has(path);
}

export function backFallback(pathname: string, search: string): string {
  const path = normalPath(pathname);
  const query = new URLSearchParams(search);
  const [, product, section, id, action] = path.split("/");
  // Route segments remain URL-encoded; reject ambiguous or non-local paths.
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return "/";
  if (profileSubview(path, query)) return "/profile";
  if (path === "/profile/driver-card/register") return "/profile";
  if (product === "profile" && section) return "/profile";
  if (product === "settings") return "/profile";
  if (product === "referee") return section === "private" ? "/referee/center/my-games" : "/profile";
  if (product === "events") {
    if (section && section !== "new" && section !== "shared" && id) return `/events/${section}`;
    return "/play";
  }
  if (product === "rides") {
    if (section === "offers" && id && id !== "new" && action === "edit")
      return `/rides/offers/${id}`;
    if (section === "requests" && id && action === "edit") return `/rides/requests/${id}`;
    if (section === "offers" && id) return "/rides/offers";
    if (section === "requests" && id) return "/rides/requests";
    return section ? "/rides" : "/";
  }
  if (product === "pitch") {
    const placeId = query.get("placeId");
    if (section === "manage" && query.has("section") && placeId)
      return `/pitch/manage?placeId=${encodeURIComponent(placeId)}`;
    if ((section === "manage" || section === "edit") && placeId)
      return `/pitch/${encodeURIComponent(placeId)}`;
    if (section === "bookings" && id) return "/pitch/bookings";
    return section ? "/pitch" : "/";
  }
  if (product === "athletes" && section === "gear-up") {
    if (id === "shops" && action && path.endsWith("/manage"))
      return `/athletes/gear-up/shops/${action}`;
    return id ? "/athletes/gear-up" : "/athletes";
  }
  if (product === "requests") {
    if (section === "fundme" && id) return "/requests/fundme";
    if (section === "donations" && id) return "/requests/donations";
    return section ? "/requests" : "/";
  }
  if (product === "teams") {
    if (section === "games" && id && action === "referee") return `/teams/games/${id}`;
    if (section && section !== "games" && id === "lineup") return `/teams/${section}`;
    if (section && section !== "games" && id === "edit") return "/teams/control";
    if (section === "challenges" && id) return "/teams/control";
    return section ? "/teams" : "/";
  }
  if (product === "tournaments")
    return id && section ? `/tournaments/${section}` : section ? "/tournaments" : "/teams";
  if (product === "hooma" && section) return id === "edit" ? `/hooma/${section}` : "/hooma";
  if (product === "athletes" && section) return "/athletes";
  if (product === "places" && section) return id === "edit" ? `/places/${section}` : "/places";
  if (product === "gamers" && section) return "/gamers";
  if (product === "admin" && section) return "/admin";
  return "/";
}

type BackTarget =
  { readonly kind: "history" } | { readonly kind: "replace"; readonly href: string };

export function backTarget(
  pathname: string,
  search: string,
  state: unknown,
  historyIndex: unknown,
  referrer = "",
  origin = "",
): BackTarget {
  const path = normalPath(pathname);
  const query = new URLSearchParams(search);
  const localState =
    typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {};
  const fallback = backFallback(path, search);
  const canPop = canPopAppHistory(historyIndex);
  // Preserve the owning editor/dashboard's existing explicit deep-link rules.
  if (profileSubview(path, query)) {
    return canPop && localState.fromProfile === true
      ? { kind: "history" }
      : { kind: "replace", href: fallback };
  }
  if (path === "/pitch/manage" && query.has("section") && query.has("placeId")) {
    return canPop && localState.pitchManageFromDashboard === true
      ? { kind: "history" }
      : { kind: "replace", href: fallback };
  }
  if (canPop) return { kind: "history" };
  // Full-document links can reset the router index. Only use a same-origin
  // referrer from the initial document, and never jump to an auth endpoint.
  if (referrer && origin) {
    try {
      const previous = new URL(referrer);
      const target = previous.pathname + previous.search + previous.hash;
      if (
        previous.origin === origin &&
        previous.pathname.startsWith("/") &&
        !previous.pathname.startsWith("//") &&
        !previous.pathname.includes("\\") &&
        !/^\/(?:login|register|account\/create)(?:\/|$)/.test(previous.pathname) &&
        target !== path + search &&
        previous.pathname !== path
      ) {
        return { kind: "replace", href: target };
      }
    } catch {
      /* Fall back to the registered product route. */
    }
  }
  return { kind: "replace", href: fallback };
}
