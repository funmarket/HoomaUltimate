import { translate, useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import { HoomaApiError } from "../http";
import english from "@hooma/ui/athletes-english";

export type AthletesTranslate = (key: keyof typeof english, options?: TranslateOptions) => string;

/** Keep English available inside the lazy Athletes and Gear Up routes. */
export function useAthletesText() {
  const { t, language } = useHoomaTranslation("athletes");
  const translate: AthletesTranslate = (key, options) =>
    t(key, { ...options, defaultValue: english[key] });
  return { language, t: translate };
}

/** Preserve actionable errors and authentication handling; translate known legacy Squad messages. */
export function squadErrorText(
  reason: unknown,
  fallback: string,
  protectedError?: (reason: unknown, fallback: string) => string,
): string {
  const message = protectedError
    ? protectedError(reason, fallback)
    : reason instanceof Error
      ? reason.message
      : fallback;
  if (reason instanceof HoomaApiError) {
    if (reason.code === "ATHLETES_NOT_FOUND") {
      return translate("athletes", "communityUnavailable", {
        defaultValue: english.communityUnavailable,
      });
    }
    if (
      reason.code === "ATHLETES_CONFLICT" &&
      reason.message === "Athletes community slug is already taken"
    ) {
      return translate("athletes", "squadNameConflict", {
        defaultValue: english.squadNameConflict,
      });
    }
  }
  return message || fallback;
}
