import i18next, { type i18n as I18nInstance, type PostProcessorModule } from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import commonEn from "./catalogs/en/common.js";
import homeEn from "./catalogs/en/home.js";
import {
  INTERFACE_FALLBACK_LANGUAGE,
  interfaceTextDirection,
  isInterfaceLanguage,
  type InterfaceLanguage,
} from "./languages.js";
import { resolveInitialInterfaceLanguage, storeLanguageChoice } from "./preference.js";

export const INTERFACE_NAMESPACES = ["common", "home"] as const;
export type InterfaceNamespace = (typeof INTERFACE_NAMESPACES)[number];

type CatalogModule = { readonly default: object };
type Loader = () => Promise<CatalogModule>;

/**
 * Lazy catalogs: one chunk per language and namespace, fetched only when that language is chosen.
 * English is bundled because it is the fallback for every missing line and the first paint.
 */
const CATALOG_LOADERS: Record<
  Exclude<InterfaceLanguage, "en">,
  Record<InterfaceNamespace, Loader>
> = {
  ar: {
    common: () => import("./catalogs/ar/common.js"),
    home: () => import("./catalogs/ar/home.js"),
  },
  fr: {
    common: () => import("./catalogs/fr/common.js"),
    home: () => import("./catalogs/fr/home.js"),
  },
  it: {
    common: () => import("./catalogs/it/common.js"),
    home: () => import("./catalogs/it/home.js"),
  },
  es: {
    common: () => import("./catalogs/es/common.js"),
    home: () => import("./catalogs/es/home.js"),
  },
  "pt-BR": {
    common: () => import("./catalogs/pt-BR/common.js"),
    home: () => import("./catalogs/pt-BR/home.js"),
  },
  de: {
    common: () => import("./catalogs/de/common.js"),
    home: () => import("./catalogs/de/home.js"),
  },
};

const RIGHT_TO_LEFT_MARK = "‏";
const STARTS_LEFT_TO_RIGHT = /^[\s\p{P}\p{S}\d]*[\p{Script=Latin}]/u;

/**
 * Arabic lines that open with a Latin name (for example "HOOMA") would otherwise be read as
 * left-to-right paragraphs. A leading right-to-left mark keeps the whole line Arabic-first; the
 * Latin name itself still renders left-to-right inside it.
 */
const arabicParagraphDirection: PostProcessorModule = {
  type: "postProcessor",
  name: "hoomaArabicParagraph",
  process(value: string, _key: unknown, _options: unknown, translator: { language?: string }) {
    return translator.language === "ar" && STARTS_LEFT_TO_RIGHT.test(value)
      ? `${RIGHT_TO_LEFT_MARK}${value}`
      : value;
  },
};

function createInstance(): I18nInstance {
  const instance = i18next.createInstance();
  instance
    .use({
      type: "backend",
      init() {},
      read(language: string, namespace: string, callback: (error: unknown, data?: object) => void) {
        const loader =
          isInterfaceLanguage(language) && language !== "en"
            ? CATALOG_LOADERS[language][namespace as InterfaceNamespace]
            : undefined;
        if (!loader) {
          callback(null, {});
          return;
        }
        loader().then(
          (module) => callback(null, module.default),
          (error: unknown) => callback(error),
        );
      },
    })
    .use(arabicParagraphDirection)
    .use(initReactI18next);
  void instance.init({
    lng: INTERFACE_FALLBACK_LANGUAGE,
    fallbackLng: INTERFACE_FALLBACK_LANGUAGE,
    supportedLngs: ["en", "ar", "fr", "it", "es", "pt-BR", "de"],
    // "pt-BR" must stay one code, not resolve through "pt".
    load: "currentOnly",
    nonExplicitSupportedLngs: false,
    ns: [...INTERFACE_NAMESPACES],
    defaultNS: "common",
    resources: { en: { common: commonEn, home: homeEn } },
    partialBundledLanguages: true,
    initAsync: false,
    postProcess: ["hoomaArabicParagraph"],
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return instance;
}

/** The one interface-language instance for the HOOMA application (Web and Telegram). */
export const hoomaI18n: I18nInstance = createInstance();

/**
 * Marks the document language for the chosen interface language. Arabic switches the text to
 * read right to left; the page layout itself is never mirrored, so the root keeps `dir="ltr"`
 * and the bars, cards and banners stay where they are.
 */
export function applyDocumentLanguage(language: InterfaceLanguage): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.lang = language;
  root.dataset.hoomaTextDirection = interfaceTextDirection(language);
}

export function currentInterfaceLanguage(): InterfaceLanguage {
  const language = hoomaI18n.language;
  return isInterfaceLanguage(language) ? language : INTERFACE_FALLBACK_LANGUAGE;
}

/**
 * Switches the interface language. Catalogs load first, then the text swaps in one render.
 * `explicit` records a person's choice on this device so it outranks Telegram/browser hints.
 */
export async function changeInterfaceLanguage(
  language: InterfaceLanguage,
  options: { readonly explicit: boolean },
): Promise<void> {
  if (options.explicit) storeLanguageChoice(language);
  await hoomaI18n.changeLanguage(language);
  applyDocumentLanguage(currentInterfaceLanguage());
}

let started: Promise<void> | null = null;

/** Applies the language this device should open in: its explicit choice, else host hints. */
export function startInterfaceLanguage(): Promise<void> {
  started ??= changeInterfaceLanguage(resolveInitialInterfaceLanguage(), { explicit: false });
  return started;
}

export function subscribeInterfaceLanguage(listener: () => void): () => void {
  hoomaI18n.on("languageChanged", listener);
  return () => hoomaI18n.off("languageChanged", listener);
}

/** Translation hook for HOOMA screens: always the shared instance above. */
export function useHoomaTranslation(namespace: InterfaceNamespace = "common") {
  return useTranslation(namespace, { i18n: hoomaI18n });
}
