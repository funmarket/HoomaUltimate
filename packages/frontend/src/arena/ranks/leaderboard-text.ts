import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui/i18n";

export function useLeaderboardText() {
  const { t, language } = useHoomaTranslation("common");
  return {
    language,
    text: (key: string, options?: TranslateOptions) => t(`arenaLeaderboard.${key}`, options),
  };
}
