import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import english from "@hooma/ui/places-english";

export type PlacesText = (key: keyof typeof english, options?: TranslateOptions) => string;

/** Keep the English fallback inside the already-lazy public Places route. */
export function usePlacesText() {
  const { t, language } = useHoomaTranslation("places");
  const translate: PlacesText = (key, options) =>
    t(key, { ...options, defaultValue: english[key] });
  return { t: translate, language };
}
