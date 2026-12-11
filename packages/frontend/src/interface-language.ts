import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  changeInterfaceLanguage,
  currentInterfaceLanguage,
  subscribeInterfaceLanguage,
  useHoomaTranslation,
  type InterfaceLanguage,
} from "@hooma/ui";
import type { HoomaApi } from "./api";
import { useHoomaFrontend } from "./context";

/**
 * Interface-language preference for the HOOMA application (Web and Telegram).
 *
 * Order of authority: the account's saved choice (signed in), else this device's explicit choice,
 * else Telegram/browser hints, else English. Language is presentation only: it never changes the
 * device time zone, location, nearby suggestions, event times or anything other people posted.
 */
export function useInterfaceLanguage(): InterfaceLanguage {
  return useSyncExternalStore(
    subscribeInterfaceLanguage,
    currentInterfaceLanguage,
    currentInterfaceLanguage,
  );
}

/**
 * A person picked a language. The page banner starts reading that language at once while the
 * catalog loads, so text and banner change together; signed-in choices are saved to the account.
 * Returns false only when the account save failed (the choice still applies on this device).
 */
export async function chooseInterfaceLanguage(
  api: Pick<HoomaApi, "identity" | "pageBanners">,
  language: InterfaceLanguage,
  options: { readonly signedIn: boolean },
): Promise<boolean> {
  api.pageBanners.setLocale(language);
  await changeInterfaceLanguage(language, { explicit: true });
  if (!options.signedIn) return true;
  try {
    await api.identity.updateInterfaceLanguage({ language });
    return true;
  } catch {
    return false;
  }
}

/** The Language row's control for the avatar menu: current language, choose, and a save notice. */
export function useInterfaceLanguageControl(signedIn: boolean) {
  const { api } = useHoomaFrontend();
  const { t } = useHoomaTranslation("common");
  const current = useInterfaceLanguage();
  const [saveFailed, setSaveFailed] = useState(false);
  const latest = useRef(0);
  const onChoose = useCallback(
    (language: InterfaceLanguage) => {
      const attempt = ++latest.current;
      setSaveFailed(false);
      void chooseInterfaceLanguage(api, language, { signedIn }).then((saved) => {
        if (attempt === latest.current) setSaveFailed(!saved);
      });
    },
    [api, signedIn],
  );
  return {
    current,
    onChoose,
    ...(saveFailed ? { notice: t("language.saveFailed") } : {}),
  } as const;
}

/**
 * Applies a signed-in account's saved language once per account. Someone who has never chosen
 * (null) keeps this device's choice or its Telegram/browser hints.
 */
export function useAccountInterfaceLanguage(
  account: { readonly id: string; readonly interfaceLanguage?: InterfaceLanguage | null } | null,
): void {
  const { api } = useHoomaFrontend();
  const applied = useRef<string | null>(null);
  const accountId = account?.id ?? null;
  const saved = account?.interfaceLanguage ?? null;
  useEffect(() => {
    if (!accountId || applied.current === accountId) return;
    applied.current = accountId;
    if (!saved || saved === currentInterfaceLanguage()) return;
    api.pageBanners.setLocale(saved);
    void changeInterfaceLanguage(saved, { explicit: true });
  }, [accountId, api, saved]);
}
