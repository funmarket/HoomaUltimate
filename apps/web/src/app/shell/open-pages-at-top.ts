import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/** Starts a newly opened page at its top. Back and Forward keep the place the browser restores. */
export function useOpenPagesAtTop(): void {
  const { pathname, hash, state } = useLocation();
  const navigationType = useNavigationType();
  const shownPath = useRef(pathname);

  useLayoutEffect(() => {
    if (shownPath.current === pathname) return;
    const previous = shownPath.current;
    shownPath.current = pathname;
    const arenaTab =
      (previous === "/arena" || previous.startsWith("/arena/")) &&
      pathname.startsWith("/arena/") &&
      state?.preserveArenaScroll === true;
    if (navigationType !== "POP" && !hash && !arenaTab) window.scrollTo(0, 0);
  }, [hash, navigationType, pathname, state]);
}
