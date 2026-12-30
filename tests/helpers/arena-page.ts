import type { ComponentType } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { PlayerCardWindow } from "../../packages/frontend/src/arena/arena-context";
import { openFlowDom } from "./flow-dom";

/** Arena as the app mounts it: at one address, inside the router, with the app's own not-found page. */
export async function openArena(
  viewer: MeResponse | null,
  address: string,
  respond: (url: string, init?: RequestInit) => unknown,
  Whistle?: ComponentType<{
    username: string;
    displayName: string;
    onClose: () => void;
    tone?: "passport";
  }>,
  /** What this phone answered to the age question before; null has never been asked. */
  age: "16+" | "under" | null = "16+",
  PlayerCard?: PlayerCardWindow,
) {
  const { React, rtl } = await openFlowDom(respond);
  window.history.replaceState(null, "", address);
  for (const key of ["location", "history", "localStorage"] as const)
    Object.defineProperty(globalThis, key, { value: window[key], configurable: true });
  if (age) window.localStorage.setItem("hooma.arena.age", age);
  else window.localStorage.removeItem("hooma.arena.age");
  window.scrollTo = () => undefined;
  window.Element.prototype.scrollIntoView = () => undefined;
  const { Link, Route, Routes, useLocation, useNavigate } = await import("react-router-dom");
  const { RoutedFrontendProvider } = await import("./routed-frontend");
  const { ArenaPage } = await import("../../packages/frontend/src/arena/ArenaPage.js");
  let path = address;
  let go: ReturnType<typeof useNavigate>;
  let state: unknown = null;
  function Address() {
    const location = useLocation();
    path = location.pathname + location.search;
    state = location.state;
    go = useNavigate();
    return null;
  }
  const view = rtl.render(
    React.createElement(
      RoutedFrontendProvider,
      {
        initialEntries: [address],
        transport: {
          baseUrl: "",
          authenticationHref: (to: string) => `/signin?returnTo=${encodeURIComponent(to)}`,
        },
      },
      React.createElement(Address),
      React.createElement(
        Routes,
        null,
        React.createElement(Route, {
          path: "/arena/*",
          element: React.createElement(ArenaPage, {
            me: viewer,
            accountLoading: false,
            accountError: "",
            Whistle,
            ...(PlayerCard ? { PlayerCard } : {}),
            notFound: React.createElement("p", null, "Page not found"),
          }),
        }),
        React.createElement(Route, {
          path: "*",
          element: React.createElement(Link, { to: "/arena" }, "Outside Arena"),
        }),
      ),
    ),
  );
  return {
    view,
    rtl,
    path: () => path,
    state: () => state,
    back: () => rtl.act(() => void go(-1)),
  };
}
