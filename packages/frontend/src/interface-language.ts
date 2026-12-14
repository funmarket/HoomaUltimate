import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  changeInterfaceLanguage,
  currentInterfaceLanguage,
  resolveInitialInterfaceLanguage,
  subscribeInterfaceLanguage,
  useHoomaTranslation,
  type InterfaceLanguage,
} from "@hooma/ui/i18n";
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

/** "unavailable": the language could not load, so nothing changed and nothing was saved. */
export type InterfaceLanguageSaveResult =
  "device" | "saved" | "failed" | "superseded" | "unavailable";

type AccountLanguageSave = (
  language: InterfaceLanguage,
  belongsToSession?: () => boolean,
) => Promise<InterfaceLanguageSaveResult>;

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
    readonly belongsToSession: () => boolean;
  } | null = null;

  async function drain() {
    running = true;
    while (queued) {
      const job = queued;
      queued = null;
      if (!job.belongsToSession()) {
        job.settle("superseded");
        continue;
      }
      let saved: boolean;
      try {
        await save(job.language);
        saved = true;
      } catch {
        saved = false;
      }
      job.settle(queued || !job.belongsToSession() ? "superseded" : saved ? "saved" : "failed");
    }
    running = false;
  }

  return (language, belongsToSession = () => true) =>
    new Promise((settle) => {
      queued?.settle("superseded");
      queued = { language, settle, belongsToSession };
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
 * Starts the page banner and the catalog together. If the newest pick cannot load, the banner goes
 * back to the language on screen; an older pick that was replaced leaves the banner to the newer one.
 */
async function activateLanguage(
  api: Pick<HoomaApi, "pageBanners">,
  language: InterfaceLanguage,
  explicit: boolean,
): Promise<"applied" | "superseded" | "unavailable"> {
  api.pageBanners.setLocale(language);
  try {
    return await changeInterfaceLanguage(language, { explicit });
  } catch {
    api.pageBanners.setLocale(currentInterfaceLanguage());
    return "unavailable";
  }
}

/**
 * A person picked a language. The page banner and the catalog start at once; once the language is
 * actually active it is kept on this device and, signed in, saved to the account alongside (the
 * text never waits for that save). A language that did not load, or was replaced by a newer pick,
 * is neither kept nor saved. The result reports the account save: "failed" means the choice still
 * applies on this device but did not reach the account.
 */
export async function chooseInterfaceLanguage(
  api: Pick<HoomaApi, "identity" | "pageBanners">,
  language: InterfaceLanguage,
  options: { readonly signedIn: boolean; readonly belongsToSession?: () => boolean },
): Promise<InterfaceLanguageSaveResult> {
  const change = await activateLanguage(api, language, true);
  if (change !== "applied") return change;
  return options.signedIn
    ? accountSaveFor(api.identity)(language, options.belongsToSession)
    : "device";
}

/** The Language row's control for the avatar menu: current language, choose, and a save notice. */
export function useInterfaceLanguageControl(accountId: string | null) {
  const { api } = useHoomaFrontend();
  const { t } = useHoomaTranslation("common");
  const current = useInterfaceLanguage();
  const [failure, setFailure] = useState<"save" | "language" | null>(null);
  const latest = useRef(0);
  const session = useRef(accountId);
  useEffect(() => {
    session.current = accountId;
    latest.current++;
    setFailure(null);
  }, [accountId]);
  const onChoose = useCallback(
    (language: InterfaceLanguage) => {
      const attempt = ++latest.current;
      setFailure(null);
      void chooseInterfaceLanguage(api, language, {
        signedIn: accountId !== null,
        belongsToSession: () => session.current === accountId,
      }).then((result) => {
        if (attempt === latest.current) {
          setFailure(result === "failed" ? "save" : result === "unavailable" ? "language" : null);
        }
      });
    },
    [api, accountId],
  );
  return {
    current,
    onChoose,
    ...(failure
      ? { notice: t(failure === "save" ? "language.saveFailed" : "language.switchFailed") }
      : {}),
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
    if (applied.current === accountId) return;
    applied.current = accountId;
    // Account readback is not a device choice. When a different account has
    // no preference, don't inherit the language loaded from the previous account.
    void activateLanguage(api, saved ?? resolveInitialInterfaceLanguage(), false);
  }, [accountId, api, saved]);
}
