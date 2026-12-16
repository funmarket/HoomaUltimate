import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import english from "@hooma/ui/athletes-english";

export type AthletesTranslate = (key: keyof typeof english, options?: TranslateOptions) => string;

/** Keep English available inside the lazy Athletes and Gear Up routes. */
export function useAthletesText() {
  const { t, language } = useHoomaTranslation("athletes");
  const translate: AthletesTranslate = (key, options) =>
    t(key, { ...options, defaultValue: english[key] });
  return { language, t: translate };
}
