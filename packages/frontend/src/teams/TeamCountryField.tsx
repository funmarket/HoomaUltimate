import { useMemo } from "react";
import { COUNTRY_CODES, type CountryCode } from "@hooma/contracts/countries";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useTeamsText } from "./use-teams-text";

export function TeamCountryField({
  value,
  disabled,
}: {
  readonly value: CountryCode | null;
  readonly disabled?: boolean;
}) {
  const t = useTeamsText();
  const { language } = useHoomaTranslation("teams");
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames(language, { type: "region" });
    const compare = new Intl.Collator(language);
    return COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
      compare.compare(a.name, b.name),
    );
  }, [language]);

  return (
    <label className="field">
      <span>{t("teamCountry")}</span>
      <select name="country" defaultValue={value ?? ""} disabled={disabled}>
        <option value="">{t("teamCountryUnset")}</option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
