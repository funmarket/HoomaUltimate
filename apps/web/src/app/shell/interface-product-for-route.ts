/** Only the active surface's catalog is needed; creation and management routes are separate. */
export function interfaceProductForRoute(pathname: string, search: string) {
  if (
    pathname === "/play" ||
    /^\/events\/[^/]+\/(?:formation|chat|check-in)$/.test(pathname) ||
    /^\/events\/shared\/[^/]+$/.test(pathname) ||
    (pathname === "/events/new" && new URLSearchParams(search).get("type") !== "WATCH")
  )
    return "play";
  if (pathname === "/" || pathname === "/telegram") return "home";
  if (pathname === "/watch") return "watch";
  if (
    pathname === "/teams" ||
    (/^\/teams\/[^/]+$/.test(pathname) && pathname !== "/teams/new") ||
    /^\/teams\/(?:challenges|games)\/[^/]+$/.test(pathname) ||
    /^\/teams\/games\/[^/]+\/referee$/.test(pathname) ||
    /^\/tournaments(?:\/[^/]+(?:\/(?:bracket|matches\/[^/]+|entries\/[^/]+\/coaching))?)?$/.test(
      pathname,
    )
  )
    return "teams";
  if (
    pathname === "/pitch" ||
    (/^\/pitch\/[^/]+$/.test(pathname) &&
      !["/pitch/bookings", "/pitch/new", "/pitch/manage", "/pitch/edit"].includes(pathname))
  )
    return "pitch";
  if (/^\/rides(?:\/(?:matchday|anywhere|offers|requests))?$/.test(pathname)) return "ride";
  if (pathname === "/places" || (/^\/places\/[^/]+$/.test(pathname) && pathname !== "/places/new"))
    return "places";
  if (pathname === "/hooma" || (/^\/hooma\/[^/]+$/.test(pathname) && pathname !== "/hooma/new"))
    return "community";
  if (
    pathname === "/requests" ||
    (/^\/requests\/[^/]+$/.test(pathname) &&
      !["/requests/new", "/requests/fundme", "/requests/donations"].includes(pathname))
  )
    return "community";
  if (/^\/athletes\/venues(?:\/|$)/.test(pathname)) return "venues";
  if (
    pathname === "/athletes" ||
    (/^\/athletes\/[^/]+$/.test(pathname) && pathname !== "/athletes/new") ||
    /^\/athletes\/gear-up\/(?:shops|products)\/[^/]+$/.test(pathname)
  )
    return "athletes";
  if (
    ["/login", "/register", "/account/create", "/profile"].includes(pathname) ||
    /^\/profile\/[^/]+$/.test(pathname)
  )
    return "profile";
  if (pathname === "/whistle") return "inbox";
  return null;
}
