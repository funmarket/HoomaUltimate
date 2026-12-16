import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui";
import english from "@hooma/ui/teams-english";

/** The route owns its immediate English fallback without adding it to the shell bundle. */
export function useTeamsText() {
  const { t } = useHoomaTranslation("teams");
  return (key: keyof typeof english, options?: TranslateOptions) =>
    t(key, { ...options, defaultValue: english[key] });
}
