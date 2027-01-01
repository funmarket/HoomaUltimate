import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui/i18n";
import { useCallback } from "react";
import english from "@hooma/ui/venues-english";

export type VenuesText = (
  key: Exclude<keyof typeof english, "catalogue">,
  options?: TranslateOptions,
) => string;

export function useVenuesText() {
  const { t: translate, language } = useHoomaTranslation("venues");
  const t: VenuesText = (key, options) =>
    translate(key, { defaultValue: english[key], ...options });
  const catalogue = useCallback(
    (value: string) =>
      translate(`catalogue.${value.replaceAll(".", "~")}`, { defaultValue: value }),
    [translate],
  );
  return { t, catalogue, language };
}
