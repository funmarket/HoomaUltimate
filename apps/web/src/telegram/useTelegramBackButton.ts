import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { dismissTopDismissibleLayer } from "@hooma/frontend/shell";
import { backTarget } from "../app/shell/back-navigation";
import type { TelegramRuntime } from "./runtime";

/** One back action for the Web control and Telegram's host-native BackButton. */
export function useTelegramBackButton(runtime: TelegramRuntime): () => void {
  const location = useLocation();
  const navigate = useNavigate();
  const goBack = useCallback(() => {
    if (dismissTopDismissibleLayer()) return;
    const target = backTarget(
      location.pathname,
      location.search,
      location.state,
      window.history.state?.idx,
      location.key === "default" ? document.referrer : "",
      window.location.origin,
    );
    if (target.kind === "history") navigate(-1);
    else navigate(target.href, { replace: true });
  }, [location.key, location.pathname, location.search, location.state, navigate]);

  useEffect(() => {
    const button = runtime.backButton;
    if (!button) return;
    if (location.pathname === "/" || location.pathname === "/telegram") {
      button.hide();
      return;
    }
    button.show();
    button.onClick(goBack);
    return () => {
      button.offClick(goBack);
    };
  }, [location.pathname, goBack, runtime.backButton]);

  return goBack;
}
