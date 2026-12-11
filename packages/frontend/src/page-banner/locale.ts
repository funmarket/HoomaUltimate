import {
  PAGE_BANNER_FALLBACK_LOCALE,
  PAGE_BANNER_LOCALES,
  type PageBannerLocale,
} from "@hooma/contracts/page-banner";

/**
 * INTERIM (temporary): picks the banner language from the Telegram user's `language_code`, then
 * the browser's `navigator.languages`, else English. It is replaced by the saved language choice
 * from the avatar-menu Language row when the interface translation milestone lands.
 */
export function matchPageBannerLocale(
  tags: readonly (string | null | undefined)[],
): PageBannerLocale {
  for (const raw of tags) {
    const tag = raw?.trim().toLowerCase();
    if (!tag) continue;
    const [language, region] = tag.split(/[-_]/);
    // Portuguese has one set: pt-BR. Any other language matches by its primary subtag.
    if (language === "pt") return "pt-BR";
    const exact = PAGE_BANNER_LOCALES.find(
      (locale) => locale.toLowerCase() === (region ? `${language}-${region}` : language),
    );
    if (exact) return exact;
    const primary = PAGE_BANNER_LOCALES.find((locale) => locale === language);
    if (primary) return primary;
  }
  return PAGE_BANNER_FALLBACK_LOCALE;
}

type LocaleSource = {
  readonly Telegram?: {
    readonly WebApp?: {
      readonly initDataUnsafe?: { readonly user?: { readonly language_code?: string } };
    };
  };
  readonly navigator?: { readonly languages?: readonly string[]; readonly language?: string };
};

export function detectPageBannerLocale(
  source: LocaleSource | undefined = typeof window === "undefined"
    ? undefined
    : (window as unknown as LocaleSource),
): PageBannerLocale {
  if (!source) return PAGE_BANNER_FALLBACK_LOCALE;
  const telegram = source.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
  const browser = source.navigator?.languages?.length
    ? source.navigator.languages
    : [source.navigator?.language];
  return matchPageBannerLocale([telegram, ...browser]);
}
