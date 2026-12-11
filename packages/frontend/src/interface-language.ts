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

export type InterfaceLanguageSaveResult = "device" | "saved" | "failed" | "superseded";

type AccountLanguageSave = (language: InterfaceLanguage) => Promise<InterfaceLanguageSaveResult>;

/**
 * Account saves run one at a time and only the newest pending choice is sent next, so the
 * account always ends on the person's final pick: with French in flight, tapping Italian then
 * Arabic finishes French, skips Italian and saves Arabic. A failed save never blocks a newer one.
 */
export function createAccountLanguageSave(
  save: (language: InterfaceLanguage) => Promise<unknown>,
): AccountLanguageSave {
  let running = false;
  let queued: {
    readonly language: InterfaceLanguage;
    readonly settle: (result: InterfaceLanguageSaveResult) => void;
  } | null = null;

  async function drain() {
    running = true;
    while (queued) {
      const job = queued;
      queued = null;
      let saved: boolean;
      try {
        await save(job.language);
        saved = true;
      } catch {
        saved = false;
      }
      job.settle(queued ? "superseded" : saved ? "saved" : "failed");
    }
    running = false;
  }

  return (language) =>
    new Promise((settle) => {
      queued?.settle("superseded");
      queued = { language, settle };
      if (!running) void drain();
    });
}

const accountSaves = new WeakMap<object, AccountLanguageSave>();

function accountSaveFor(identity: Pick<HoomaApi["identity"], "updateInterfaceLanguage">) {
  let save = accountSaves.get(identity);
  if (!save) {
    save = createAccountLanguageSave((language) => identity.updateInterfaceLanguage({ language }));
    accountSaves.set(identity, save);
  }
  return save;
}

/**
 * A person picked a language. The page banner and the catalog start at once, and neither waits
 * for the account save, which runs alongside (signed in only). The result reports that save:
 * "failed" means the choice still applies on this device but did not reach the account.
 */
export async function chooseInterfaceLanguage(
  api: Pick<HoomaApi, "identity" | "pageBanners">,
  language: InterfaceLanguage,
  options: { readonly signedIn: boolean },
): Promise<InterfaceLanguageSaveResult> {
  api.pageBanners.setLocale(language);
  const accountSave = options.signedIn ? accountSaveFor(api.identity)(language) : null;
  await changeInterfaceLanguage(language, { explicit: true });
  return accountSave ? accountSave : "device";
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
      void chooseInterfaceLanguage(api, language, { signedIn }).then((result) => {
        if (attempt === latest.current) setSaveFailed(result === "failed");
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
