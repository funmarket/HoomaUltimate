/**
 * The translation engine (i18next), loaded only when a language other than English is active.
 * English is served by the light runtime from the bundled catalog, so English sessions never
 * download, parse or initialize this chunk.
 */
import i18next, { type PostProcessorModule } from "i18next";
import { INTERFACE_FALLBACK_LANGUAGE, INTERFACE_LANGUAGES } from "./languages.js";
import type { InterfaceLanguage } from "./languages.js";
import { type InterfaceNamespace, type TranslateOptions } from "./namespaces.js";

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
    play: () => import("./catalogs/ar/play.js"),
    watch: () => import("./catalogs/ar/watch.js"),
    teams: () => import("./catalogs/ar/teams.js"),
    pitch: () => import("./catalogs/ar/pitch.js"),
    ride: () => import("./catalogs/ar/ride.js"),
    places: () => import("./catalogs/ar/places.js"),
    venues: () => import("./catalogs/ar/venues.js"),
    community: () => import("./catalogs/ar/community.js"),
    athletes: () => import("./catalogs/ar/athletes.js"),
    profile: () => import("./catalogs/ar/profile.js"),
    inbox: () => import("./catalogs/ar/inbox.js"),
  },
  fr: {
    common: () => import("./catalogs/fr/common.js"),
    home: () => import("./catalogs/fr/home.js"),
    play: () => import("./catalogs/fr/play.js"),
    watch: () => import("./catalogs/fr/watch.js"),
    teams: () => import("./catalogs/fr/teams.js"),
    pitch: () => import("./catalogs/fr/pitch.js"),
    ride: () => import("./catalogs/fr/ride.js"),
    places: () => import("./catalogs/fr/places.js"),
    venues: () => import("./catalogs/fr/venues.js"),
    community: () => import("./catalogs/fr/community.js"),
    athletes: () => import("./catalogs/fr/athletes.js"),
    profile: () => import("./catalogs/fr/profile.js"),
    inbox: () => import("./catalogs/fr/inbox.js"),
  },
  it: {
    common: () => import("./catalogs/it/common.js"),
    home: () => import("./catalogs/it/home.js"),
    play: () => import("./catalogs/it/play.js"),
    watch: () => import("./catalogs/it/watch.js"),
    teams: () => import("./catalogs/it/teams.js"),
    pitch: () => import("./catalogs/it/pitch.js"),
    ride: () => import("./catalogs/it/ride.js"),
    places: () => import("./catalogs/it/places.js"),
    venues: () => import("./catalogs/it/venues.js"),
    community: () => import("./catalogs/it/community.js"),
    athletes: () => import("./catalogs/it/athletes.js"),
    profile: () => import("./catalogs/it/profile.js"),
    inbox: () => import("./catalogs/it/inbox.js"),
  },
  es: {
    common: () => import("./catalogs/es/common.js"),
    home: () => import("./catalogs/es/home.js"),
    play: () => import("./catalogs/es/play.js"),
    watch: () => import("./catalogs/es/watch.js"),
    teams: () => import("./catalogs/es/teams.js"),
    pitch: () => import("./catalogs/es/pitch.js"),
    ride: () => import("./catalogs/es/ride.js"),
    places: () => import("./catalogs/es/places.js"),
    venues: () => import("./catalogs/es/venues.js"),
    community: () => import("./catalogs/es/community.js"),
    athletes: () => import("./catalogs/es/athletes.js"),
    profile: () => import("./catalogs/es/profile.js"),
    inbox: () => import("./catalogs/es/inbox.js"),
  },
  "pt-BR": {
    common: () => import("./catalogs/pt-BR/common.js"),
    home: () => import("./catalogs/pt-BR/home.js"),
    play: () => import("./catalogs/pt-BR/play.js"),
    watch: () => import("./catalogs/pt-BR/watch.js"),
    teams: () => import("./catalogs/pt-BR/teams.js"),
    pitch: () => import("./catalogs/pt-BR/pitch.js"),
    ride: () => import("./catalogs/pt-BR/ride.js"),
    places: () => import("./catalogs/pt-BR/places.js"),
    venues: () => import("./catalogs/pt-BR/venues.js"),
    community: () => import("./catalogs/pt-BR/community.js"),
    athletes: () => import("./catalogs/pt-BR/athletes.js"),
    profile: () => import("./catalogs/pt-BR/profile.js"),
    inbox: () => import("./catalogs/pt-BR/inbox.js"),
  },
  de: {
    common: () => import("./catalogs/de/common.js"),
    home: () => import("./catalogs/de/home.js"),
    play: () => import("./catalogs/de/play.js"),
    watch: () => import("./catalogs/de/watch.js"),
    teams: () => import("./catalogs/de/teams.js"),
    pitch: () => import("./catalogs/de/pitch.js"),
    ride: () => import("./catalogs/de/ride.js"),
    places: () => import("./catalogs/de/places.js"),
    venues: () => import("./catalogs/de/venues.js"),
    community: () => import("./catalogs/de/community.js"),
    athletes: () => import("./catalogs/de/athletes.js"),
    profile: () => import("./catalogs/de/profile.js"),
    inbox: () => import("./catalogs/de/inbox.js"),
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
engine.use(arabicParagraphDirection);
const ready = engine.init({
  lng: INTERFACE_FALLBACK_LANGUAGE,
  fallbackLng: false, // English fallback is provided by the lightweight runtime.
  supportedLngs: [...INTERFACE_LANGUAGES],
  // "pt-BR" must stay one code, not resolve through "pt".
  load: "currentOnly",
  nonExplicitSupportedLngs: false,
  ns: [],
  defaultNS: "common",
  resources: {},
  partialBundledLanguages: true,
  initAsync: false,
  postProcess: ["hoomaArabicParagraph"],
  interpolation: { escapeValue: false },
});

/** Load exactly the requested language and namespaces. The engine's own resource
 * store retains successful bundles; a failed import is never marked loaded. */
export async function activate(
  language: InterfaceLanguage,
  required: readonly InterfaceNamespace[],
): Promise<void> {
  await ready;
  if (language === "en") return;
  await Promise.all(
    required.map(async (namespace) => {
      if (engine.hasResourceBundle(language, namespace)) return;
      const load = CATALOG_LOADERS[language][namespace];
      const module = await load().catch(() => load());
      if (!engine.hasResourceBundle(language, namespace)) {
        engine.addResourceBundle(language, namespace, module.default);
      }
    }),
  );
}

export function translate(
  namespace: InterfaceNamespace,
  key: string,
  options: TranslateOptions = {},
  language?: InterfaceLanguage,
): string {
  return engine.t(key, { ...options, ns: namespace, ...(language ? { lng: language } : {}) });
}
