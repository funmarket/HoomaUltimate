import type { HomeLocation } from "@hooma/contracts";
import React, { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import {
  currentInterfaceLanguage,
  startInterfaceLanguage,
  subscribeInterfaceLanguage,
} from "@hooma/ui/i18n";
import { createHoomaApi, HoomaApiError, request, type HoomaApi, type HoomaTransport } from "./api";

type FrontendContextValue = {
  readonly api: HoomaApi;
  readonly transport: HoomaTransport;
  readonly protectedError: (reason: unknown, fallback: string) => string;
  readonly authenticationHref: (returnTo: string) => string | null;
  readonly createAccountFromDeliveryIdentity: (homeLocation?: HomeLocation | null) => Promise<void>;
};

const FrontendContext = createContext<FrontendContextValue | null>(null);

export function HoomaFrontendProvider({
  transport,
  children,
}: {
  readonly transport: HoomaTransport;
  readonly children: ReactNode;
}) {
  const api = useMemo(() => createHoomaApi(transport), [transport]);
  // The page banner follows the interface language: one choice drives both. It opens in the
  // language this device will show, so it starts following only once that language is on screen;
  // before then the interface still reads English and would fetch an English banner for nothing.
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let ended = false;
    const follow = () => api.pageBanners.setLocale(currentInterfaceLanguage());
    const start = () => {
      if (ended) return;
      unsubscribe = subscribeInterfaceLanguage(follow);
      follow();
    };
    void startInterfaceLanguage().then(start, start);
    return () => {
      ended = true;
      unsubscribe?.();
    };
  }, [api]);
  const value = useMemo<FrontendContextValue>(
    () => ({
      api,
      transport,
      protectedError(reason, fallback) {
        if (reason instanceof HoomaApiError && reason.code === "AUTH_REQUIRED") {
          transport.onAuthenticationRequired?.();
        }
        return reason instanceof Error ? reason.message : fallback;
      },
      authenticationHref(returnTo) {
        return transport.authenticationHref?.(returnTo) ?? null;
      },
      async createAccountFromDeliveryIdentity(homeLocation) {
        await request<{ ok: true }>(transport, "/api/public/v1/auth/telegram/account", {
          method: "POST",
          ...(homeLocation ? { body: JSON.stringify({ homeLocation }) } : {}),
        });
      },
    }),
    [api, transport],
  );
  return React.createElement(FrontendContext.Provider, { value }, children);
}

export function useHoomaFrontend(): FrontendContextValue {
  const value = useContext(FrontendContext);
  if (!value) throw new Error("useHoomaFrontend must be used inside HoomaFrontendProvider");
  return value;
}
