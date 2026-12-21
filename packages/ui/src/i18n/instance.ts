import { useCallback, useSyncExternalStore } from "react";
import commonEn from "./catalogs/en/common.js";
import homeEn from "./catalogs/en/home.js";
import mapsEn from "./catalogs/en/maps.js";
import {
  INTERFACE_FALLBACK_LANGUAGE,
  interfaceTextDirection,
  type InterfaceLanguage,
} from "./languages.js";
import { resolveInitialInterfaceLanguage, storeLanguageChoice } from "./preference.js";
import {
  requiredInterfaceNamespaces,
  type InterfaceProductNamespace,
  type InterfaceNamespace,
  type TranslateOptions,
} from "./namespaces.js";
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
const ENGLISH: Partial<Record<InterfaceNamespace, CatalogTree>> = {
  common: commonEn,
  // Keep the initial Home screen synchronous for the existing cold-start contract.
  home: homeEn,
  // Shared map controls are small and used by every product's pickers, so they stay synchronous.
  maps: mapsEn,
};

const ENGLISH_PRODUCT_LOADERS = {
  play: () => import("./catalogs/en/play.js"),
  watch: () => import("./catalogs/en/watch.js"),
  teams: () => import("./catalogs/en/teams.js"),
  pitch: () => import("./catalogs/en/pitch.js"),
  ride: () => import("./catalogs/en/ride.js"),
  places: () => import("./catalogs/en/places.js"),
  community: () => import("./catalogs/en/community.js"),
  athletes: () => import("./catalogs/en/athletes.js"),
  profile: () => import("./catalogs/en/profile.js"),
  inbox: () => import("./catalogs/en/inbox.js"),
};
type LazyEnglishProduct = keyof typeof ENGLISH_PRODUCT_LOADERS;

function isLazyEnglishProduct(
  product: InterfaceProductNamespace | null,
): product is LazyEnglishProduct {
  return product !== null && Object.hasOwn(ENGLISH_PRODUCT_LOADERS, product);
}

let language: InterfaceLanguage = INTERFACE_FALLBACK_LANGUAGE;
let engine: Engine | null = null;
let revision = 0;
let latestRequest = 0;
let pendingRequest: number | null = null;
// Only one current activation needs to be woken by an active-screen change.
let wakeActivation: (() => void) | undefined;
let activeProduct: InterfaceProductNamespace | null = "home";
let englishUnavailable: InterfaceProductNamespace | null = null;
const listeners = new Set<() => void>();

function notify() {
  revision += 1;
  for (const listener of [...listeners]) listener();
}

async function prepareEnglish(product: InterfaceProductNamespace | null) {
  if (isLazyEnglishProduct(product) && !ENGLISH[product]) {
    const load: () => Promise<{ readonly default: CatalogTree }> = ENGLISH_PRODUCT_LOADERS[product];
    try {
      ENGLISH[product] = (await load().catch(() => load())).default;
      if (englishUnavailable === product) englishUnavailable = null;
    } catch (error) {
      if (activeProduct === product && !ENGLISH[product]) {
        englishUnavailable = product;
        notify();
      }
      throw error;
    }
  }
}

/** Prepares only the screen now being visited. This never changes the language preference. */
export async function setInterfaceProduct(
  product: InterfaceProductNamespace | null,
): Promise<void> {
  if (product !== activeProduct) {
    activeProduct = product;
    wakeActivation?.();
  }
  const current = language;
  const missingEnglish = isLazyEnglishProduct(product) && !ENGLISH[product];
  try {
    await Promise.all([
      prepareEnglish(product),
      pendingRequest === null && current !== INTERFACE_FALLBACK_LANGUAGE
        ? engine?.activate(current, requiredInterfaceNamespaces(product))
        : undefined,
    ]);
  } finally {
    if (
      (missingEnglish || current !== INTERFACE_FALLBACK_LANGUAGE) &&
      activeProduct === product &&
      language === current
    )
      notify();
  }
}

/** Prepares a visible overlay without changing the active route or language preference. */
export async function prepareInterfaceOverlay(
  namespace: InterfaceProductNamespace,
  requestedLanguage: InterfaceLanguage,
): Promise<void> {
  if (requestedLanguage !== language) return;
  try {
    await Promise.all([
      prepareEnglish(namespace),
      requestedLanguage === INTERFACE_FALLBACK_LANGUAGE
        ? undefined
        : engine?.activate(requestedLanguage, [namespace]),
    ]);
  } finally {
    if (requestedLanguage === language) notify();
  }
}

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
  const line =
    englishLine(namespace, key) ??
    options.defaultValue ??
    (isLazyEnglishProduct(namespace === "common" ? null : namespace)
      ? commonEn.language.screenUnavailable
      : key);
  if (engine && language !== "en") {
    return engine.translate(namespace, key, { ...options, defaultValue: line }, language);
  }
  return interpolate(line, options);
}

export function hasInterfaceEnglish(namespace: InterfaceNamespace): boolean {
  return Boolean(ENGLISH[namespace]);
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
  pendingRequest = request;
  wakeActivation?.();

  function loadFor(product: InterfaceProductNamespace | null) {
    const loadLanguage = async () => {
      if (next === "en") return;
      engine ??= await import("./engine.js");
      if (request === latestRequest && activeProduct === product) {
        await engine.activate(next, requiredInterfaceNamespaces(product));
      }
    };
    return Promise.all([prepareEnglish(product), loadLanguage()]);
  }

  while (request === latestRequest) {
    const product = activeProduct;
    let wake!: () => void;
    const changed = new Promise<"changed">((resolve) => {
      wake = () => resolve("changed");
    });
    wakeActivation = wake;
    try {
      // Already-issued imports can finish in the background. They may cache
      // their own locale, but must not gate or commit the new route's language.
      const outcome = await Promise.race([loadFor(product).then(() => "ready" as const), changed]);
      if (outcome === "changed" || product !== activeProduct) continue;
      break;
    } catch (error) {
      if (request !== latestRequest) return "superseded";
      if (product !== activeProduct) continue;
      pendingRequest = null;
      void setInterfaceProduct(product).catch(() => undefined);
      throw error;
    } finally {
      if (wakeActivation === wake) wakeActivation = undefined;
    }
  }
  if (request !== latestRequest) return "superseded";
  pendingRequest = null;
  if (options.explicit) storeLanguageChoice(next);
  applyDocumentLanguage(next);
  if (next !== language) {
    language = next;
    notify();
  }
  return "applied";
}

let started: Promise<void> | null = null;

/**
 * Applies the language this device should open in: its explicit choice, else host hints. An
 * English start changes nothing on screen, so it causes no re-render and loads no engine.
 */
export function startInterfaceLanguage(): Promise<void> {
  started ??=
    latestRequest > 0
      ? Promise.resolve()
      : changeInterfaceLanguage(resolveInitialInterfaceLanguage(), { explicit: false }).then(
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
  return {
    t,
    language,
    ready: hasInterfaceEnglish(namespace),
    unavailable: englishUnavailable === namespace,
  };
}
