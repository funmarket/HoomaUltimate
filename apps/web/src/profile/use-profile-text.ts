import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui/i18n";
import english from "@hooma/ui/profile-english";

export type ProfileTranslate = (key: keyof typeof english, options?: TranslateOptions) => string;

/** Keep English immediately available inside the already-lazy Profile and account routes. */
export function useProfileText() {
  const { t, language } = useHoomaTranslation("profile");
  return {
    language,
    t: (key: keyof typeof english, options?: TranslateOptions) =>
      t(key, { ...options, defaultValue: english[key] }),
  };
}
