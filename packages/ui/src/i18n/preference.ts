import {
  detectInterfaceLanguage,
  isInterfaceLanguage,
  type InterfaceLanguage,
} from "./languages.js";

/**
 * The explicit language choice on this device. It is written only when a person picks a language
 * (or their account's saved choice is applied), never from detection, so detection can keep
 * following Telegram/browser hints for people who have not chosen.
 */
export const INTERFACE_LANGUAGE_STORAGE_KEY = "hooma.interfaceLanguage";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Storage can be blocked (private modes, embedded WebViews): the choice then lasts the session.
    return null;
  }
}

export function readStoredLanguageChoice(): InterfaceLanguage | null {
  try {
    const value = storage()?.getItem(INTERFACE_LANGUAGE_STORAGE_KEY);
    return isInterfaceLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeLanguageChoice(language: InterfaceLanguage): void {
  try {
    storage()?.setItem(INTERFACE_LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Not persisted on this device; the in-memory choice still applies.
  }
}

/** Explicit choice on this device first; otherwise the host hints (Telegram, browser), else English. */
export function resolveInitialInterfaceLanguage(): InterfaceLanguage {
  return readStoredLanguageChoice() ?? detectInterfaceLanguage();
}
