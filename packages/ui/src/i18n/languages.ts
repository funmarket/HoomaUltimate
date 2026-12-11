/**
 * HOOMA interface languages: the one list shared by Web and Telegram (one application).
 *
 * The account wire schema (contracts package) and the PageBanner locales mirror this
 * list; a regression test keeps the three identical.
 */
export const INTERFACE_LANGUAGES = ["en", "ar", "fr", "it", "es", "pt-BR", "de"] as const;
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
export const INTERFACE_FALLBACK_LANGUAGE: InterfaceLanguage = "en";

export type InterfaceTextDirection = "ltr" | "rtl";

export interface InterfaceLanguageDetails {
  readonly id: InterfaceLanguage;
  /** The language's own name. Never translated: people find their language by how it is written. */
  readonly nativeName: string;
  readonly textDirection: InterfaceTextDirection;
}

export const INTERFACE_LANGUAGE_DETAILS: readonly InterfaceLanguageDetails[] = [
  { id: "en", nativeName: "English", textDirection: "ltr" },
  { id: "ar", nativeName: "العربية", textDirection: "rtl" },
  { id: "fr", nativeName: "Français", textDirection: "ltr" },
  { id: "it", nativeName: "Italiano", textDirection: "ltr" },
  { id: "es", nativeName: "Español", textDirection: "ltr" },
  { id: "pt-BR", nativeName: "Português (Brasil)", textDirection: "ltr" },
  { id: "de", nativeName: "Deutsch", textDirection: "ltr" },
];

export function isInterfaceLanguage(value: unknown): value is InterfaceLanguage {
  return typeof value === "string" && (INTERFACE_LANGUAGES as readonly string[]).includes(value);
}

export function interfaceTextDirection(language: InterfaceLanguage): InterfaceTextDirection {
  return language === "ar" ? "rtl" : "ltr";
}

/**
 * Matches language tags (Telegram `language_code`, then `navigator.languages`) to the seven, in
 * order, else English. Portuguese has one set: pt-BR.
 */
export function matchInterfaceLanguage(
  tags: readonly (string | null | undefined)[],
): InterfaceLanguage {
  for (const raw of tags) {
    const tag = raw?.trim().toLowerCase();
    if (!tag) continue;
    const [language, region] = tag.split(/[-_]/);
    if (language === "pt") return "pt-BR";
    const exact = INTERFACE_LANGUAGES.find(
      (candidate) => candidate.toLowerCase() === (region ? `${language}-${region}` : language),
    );
    if (exact) return exact;
    const primary = INTERFACE_LANGUAGES.find((candidate) => candidate === language);
    if (primary) return primary;
  }
  return INTERFACE_FALLBACK_LANGUAGE;
}

export type InterfaceLanguageHintSource = {
  readonly Telegram?: {
    readonly WebApp?: {
      readonly initDataUnsafe?: { readonly user?: { readonly language_code?: string } };
    };
  };
  readonly navigator?: { readonly languages?: readonly string[]; readonly language?: string };
};

function browserSource(): InterfaceLanguageHintSource | undefined {
  return typeof window === "undefined"
    ? undefined
    : (window as unknown as InterfaceLanguageHintSource);
}

/** Host hints only (Telegram, then browser). Used until a person explicitly chooses a language. */
export function detectInterfaceLanguage(
  source: InterfaceLanguageHintSource | undefined = browserSource(),
): InterfaceLanguage {
  if (!source) return INTERFACE_FALLBACK_LANGUAGE;
  const telegram = source.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
  const browser = source.navigator?.languages?.length
    ? source.navigator.languages
    : [source.navigator?.language];
  return matchInterfaceLanguage([telegram, ...browser]);
}
