import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import english from "@hooma/ui/pitch-english";

/** Keep English immediately available inside the already-lazy Pitch route. */
export function usePitchText() {
  const { t, language } = useHoomaTranslation("pitch");
  return {
    language,
    t: (key: keyof typeof english, options?: TranslateOptions) =>
      t(key, { ...options, defaultValue: english[key] }),
  };
}
