import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { dismissTopDismissibleLayer } from "@hooma/frontend/shell";
import type { TelegramRuntime } from "./runtime";

export function useTelegramBackButton(runtime: TelegramRuntime): void {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const button = runtime.backButton;
    if (!button) return;

    // An open sheet/dialog closes first; the host only navigates when nothing is open.
    const goBack = () => {
      if (!dismissTopDismissibleLayer()) navigate(-1);
    };
    if (location.pathname === "/" || location.pathname === "/telegram") {
      button.hide();
      return;
    }

    button.show();
    button.onClick(goBack);
    return () => {
      button.offClick(goBack);
    };
  }, [location.pathname, navigate, runtime.backButton]);
}
