/**
 * The translation engine (i18next), loaded only when a language other than English is active.
 * English is served by the light runtime from the bundled catalog, so English sessions never
 * download, parse or initialize this chunk.
 */
import i18next, { type PostProcessorModule } from "i18next";
import commonEn from "./catalogs/en/common.js";
import homeEn from "./catalogs/en/home.js";
import {
  INTERFACE_FALLBACK_LANGUAGE,
  INTERFACE_LANGUAGES,
  isInterfaceLanguage,
} from "./languages.js";
import type { InterfaceLanguage } from "./languages.js";
import {
  INTERFACE_NAMESPACES,
  type InterfaceNamespace,
  type TranslateOptions,
} from "./namespaces.js";

type CatalogModule = { readonly default: object };
type Loader = () => Promise<CatalogModule>;

/** One chunk per language and namespace, fetched only when that language is chosen. */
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
  process(
    value: string,
    _key: unknown,
    options: { lng?: string } | undefined,
    translator: { language?: string },
  ) {
    // Text is translated for the language on screen (`lng`), not whichever language the engine last
    // attempted, so the Arabic rule follows the requested language.
    const language = options?.lng ?? translator.language;
    return language === "ar" && STARTS_LEFT_TO_RIGHT.test(value)
      ? `${RIGHT_TO_LEFT_MARK}${value}`
      : value;
  },
};

const engine = i18next.createInstance();
engine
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
  .use(arabicParagraphDirection);
const ready = engine.init({
  lng: INTERFACE_FALLBACK_LANGUAGE,
  fallbackLng: INTERFACE_FALLBACK_LANGUAGE,
  supportedLngs: [...INTERFACE_LANGUAGES],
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
});

const loaded = (language: InterfaceLanguage) =>
  INTERFACE_NAMESPACES.every((namespace) => engine.hasResourceBundle(language, namespace));

/**
 * Loads the language's catalogs; resolves once its text is ready to render. i18next resolves
 * `changeLanguage` and keeps the language even when a catalog chunk failed to load, and it
 * remembers that failure so asking again does not retry. A missing catalog is therefore reloaded
 * once explicitly, and reported when it still is not there.
 */
export async function activate(language: InterfaceLanguage): Promise<void> {
  await ready;
  await engine.changeLanguage(language);
  if (!loaded(language)) await engine.reloadResources(language, [...INTERFACE_NAMESPACES]);
  if (!loaded(language)) throw new Error(`The ${language} catalogs did not load`);
}

export function translate(
  namespace: InterfaceNamespace,
  key: string,
  options: TranslateOptions = {},
  language?: InterfaceLanguage,
): string {
  return engine.t(key, { ...options, ns: namespace, ...(language ? { lng: language } : {}) });
}
