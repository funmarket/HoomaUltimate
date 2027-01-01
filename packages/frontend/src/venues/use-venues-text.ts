import { useHoomaTranslation, type TranslateOptions } from "@hooma/ui/i18n";
import english from "@hooma/ui/venues-english";

export type VenuesText = (key: keyof typeof english, options?: TranslateOptions) => string;

export function useVenuesText() {
  const { t: translate, language } = useHoomaTranslation("venues");
  const t: VenuesText = (key, options) => translate(key, { defaultValue: english[key], ...options });
  const catalogue = (value: string) => translate(`catalogue.${value.replaceAll(".", "~")}`, { defaultValue: value });
  return { t, catalogue, language };
}
