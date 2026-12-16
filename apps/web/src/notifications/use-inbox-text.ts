import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui/i18n";

export type InboxText = (key: string, defaultValue: string, options?: TranslateOptions) => string;

/** Keep the eager bell's existing English first paint; load its catalog on demand. */
export function useInboxText() {
  const { t, language } = useHoomaTranslation("inbox");
  return {
    language,
    t: (key: string, defaultValue: string, options?: TranslateOptions) =>
      t(key, { ...options, defaultValue }),
  };
}

export function whistleRoomCopy(t: InboxText) {
  return {
    loadingOlder: t("loadingOlder", "Loading older…"),
    loadOlder: t("loadOlder", "↑ Load older"),
    loading: t("listening", "Listening for Whistles…"),
    latest: t("latest", "↓ Latest"),
  };
}

export function whistleComposerCopy(t: InboxText) {
  return {
    sending: t("sending", "Sending…"),
    send: t("whistle", "Whistle"),
    count: (count: number, limit: number) =>
      t("characters", "{{count}}/{{limit}} graphemes", { count, limit }),
    remaining: (count: number) => t("remaining", " · {{count}}/11 left today", { count }),
  };
}
