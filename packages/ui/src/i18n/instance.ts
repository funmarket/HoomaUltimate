import { useCallback, useSyncExternalStore } from "react";
import commonEn from "./catalogs/en/common.js";
import homeEn from "./catalogs/en/home.js";
import {
  INTERFACE_FALLBACK_LANGUAGE,
  interfaceTextDirection,
  type InterfaceLanguage,
} from "./languages.js";
import { resolveInitialInterfaceLanguage, storeLanguageChoice } from "./preference.js";
import type { InterfaceNamespace, TranslateOptions } from "./namespaces.js";
import type * as EngineModule from "./engine.js";

export { INTERFACE_NAMESPACES } from "./namespaces.js";
export type { InterfaceNamespace, TranslateOptions } from "./namespaces.js";

/**
 * The one interface-language authority for the HOOMA application (Web and Telegram).
 *
 * This runtime is deliberately light: English text comes straight from the bundled English
 * catalog, so startup (and every English session) needs no translation engine. Any other
 * language loads the engine chunk (i18next) together with that language's catalogs, and the
 * text switches in one render once they are ready.
 */
type Engine = typeof EngineModule;

type CatalogTree = { readonly [key: string]: string | CatalogTree };
const ENGLISH: Record<InterfaceNamespace, CatalogTree> = { common: commonEn, home: homeEn };

let language: InterfaceLanguage = INTERFACE_FALLBACK_LANGUAGE;
let engine: Engine | null = null;
let revision = 0;
let latestRequest = 0;
const listeners = new Set<() => void>();

function englishLine(namespace: InterfaceNamespace, key: string): string | undefined {
  let node: string | CatalogTree | undefined = ENGLISH[namespace];
  for (const part of key.split(".")) {
    if (typeof node !== "object") return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

function interpolate(text: string, options: TranslateOptions): string {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, name: string) => {
    const value = options[name];
    return value === undefined ? match : String(value);
  });
}

/** Translates one line in the active language; missing lines fall back to English. */
export function translate(
  namespace: InterfaceNamespace,
  key: string,
  options: TranslateOptions = {},
): string {
  if (engine && language !== "en") return engine.translate(namespace, key, options, language);
  const line = englishLine(namespace, key) ?? options.defaultValue ?? key;
  return interpolate(line, options);
}

export function currentInterfaceLanguage(): InterfaceLanguage {
  return language;
}

export function subscribeInterfaceLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Marks the document language for the chosen interface language. Arabic switches the text to
 * read right to left; the page layout itself is never mirrored, so the root keeps `dir="ltr"`
 * and the bars, cards and banners stay where they are.
 */
export function applyDocumentLanguage(next: InterfaceLanguage): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.lang = next;
  root.dataset.hoomaTextDirection = interfaceTextDirection(next);
}

export type InterfaceLanguageChange = "applied" | "superseded";

/**
 * Switches the interface language. Catalogs load first, then the text swaps in one render; when
 * picks overlap, only the newest one is applied ("superseded" for the rest, including their
 * failures). A device choice (`explicit`) is recorded only once its language is actually active,
 * so Telegram/browser hints keep applying until a language has really been chosen. If the newest
 * pick cannot load, this rejects and the language on screen stays as it was.
 */
export async function changeInterfaceLanguage(
  next: InterfaceLanguage,
  options: { readonly explicit: boolean },
): Promise<InterfaceLanguageChange> {
  const request = ++latestRequest;
  if (next !== "en") {
    try {
      engine ??= await import("./engine.js");
      await engine.activate(next);
    } catch (error) {
      if (request === latestRequest) throw error;
      return "superseded";
    }
  }
  if (request !== latestRequest) return "superseded";
  if (options.explicit) storeLanguageChoice(next);
  applyDocumentLanguage(next);
  if (next !== language) {
    language = next;
    revision += 1;
    for (const listener of [...listeners]) listener();
  }
  return "applied";
}

let started: Promise<void> | null = null;

/**
 * Applies the language this device should open in: its explicit choice, else host hints. An
 * English start changes nothing on screen, so it causes no re-render and loads no engine.
 */
export function startInterfaceLanguage(): Promise<void> {
  started ??= changeInterfaceLanguage(resolveInitialInterfaceLanguage(), { explicit: false }).then(
    () => undefined,
  );
  return started;
}

const getRevision = () => revision;

/** Translation hook for HOOMA screens: re-renders only when the interface language changes. */
export function useHoomaTranslation(namespace: InterfaceNamespace = "common") {
  const current = useSyncExternalStore(subscribeInterfaceLanguage, getRevision, getRevision);
  const t = useCallback(
    (key: string, options?: TranslateOptions) => translate(namespace, key, options),
    // `current` (the revision) gives `t` a new identity whenever the language changes.
    [namespace, current],
  );
  return { t, language };
}
