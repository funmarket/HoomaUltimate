import type { PageBannerLocale } from "@hooma/contracts/page-banner";
import {
  detectInterfaceLanguage,
  matchInterfaceLanguage,
  resolveInitialInterfaceLanguage,
  type InterfaceLanguageHintSource,
} from "@hooma/ui/i18n";

/**
 * The PageBanner language is the interface language. These names stay for existing callers; the
 * matching and detection now live in the shared localization module in `@hooma/ui`.
 *
 * Telegram `language_code`, then the browser's languages, else English: used only while a person
 * has not explicitly chosen a language (avatar menu → Language).
 */
export function matchPageBannerLocale(
  tags: readonly (string | null | undefined)[],
): PageBannerLocale {
  return matchInterfaceLanguage(tags);
}

export function detectPageBannerLocale(source?: InterfaceLanguageHintSource): PageBannerLocale {
  return detectInterfaceLanguage(source);
}

/** The banner language a session opens with: this device's explicit choice, else the hints. */
export function initialPageBannerLocale(): PageBannerLocale {
  return resolveInitialInterfaceLanguage();
}
