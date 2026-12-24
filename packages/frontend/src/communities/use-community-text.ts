import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import english from "@hooma/ui/community-english";

export type CommunityTranslator = (key: keyof typeof english, options?: TranslateOptions) => string;

export function useCommunityText() {
  const { t, language } = useHoomaTranslation("community");
  const translate: CommunityTranslator = (key, options) =>
    t(key, { ...options, defaultValue: english[key] });
  return { language, t: translate };
}
