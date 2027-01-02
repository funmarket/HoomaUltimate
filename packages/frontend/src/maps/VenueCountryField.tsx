import { useEffect, useMemo, useState } from "react";
import { COUNTRY_CODES } from "@hooma/contracts/countries";
import { prepareInterfaceOverlay, useHoomaTranslation } from "@hooma/ui/i18n";
import english from "@hooma/ui/profile-english";

export function VenueCountryField({
  value,
  onChange,
  name = "venueCountryCode",
  className,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly name?: string;
  readonly className?: string;
}) {
  const { t, language } = useHoomaTranslation("profile");
  useEffect(() => {
    void prepareInterfaceOverlay("profile", language).catch(() => undefined);
  }, [language]);
  const [query, setQuery] = useState("");
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([language], { type: "region" });
    return COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
      a.name.localeCompare(b.name, language),
    );
  }, [language]);
  const term = query.trim().toLocaleLowerCase(language);

  return (
    <>
      <label className={className ?? "hooma-field"}>
        <span>
          {t("homeLocationSearchCountry", { defaultValue: english.homeLocationSearchCountry })}
        </span>
        <input
          className={className ? "play-input" : undefined}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <label className={className ?? "hooma-field"}>
        <span>{t("homeLocationCountry", { defaultValue: english.homeLocationCountry })}</span>
        <select
          className={className ? "play-input" : undefined}
          name={name}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setQuery("");
          }}
        >
          <option value="">
            {t("homeLocationChooseCountry", { defaultValue: english.homeLocationChooseCountry })}
          </option>
          {countries
            .filter(
              (country) =>
                country.code === value ||
                country.code.toLowerCase() === term ||
                country.name.toLocaleLowerCase(language).includes(term),
            )
            .map((country) => (
              <option value={country.code} key={country.code}>
                {country.name}
              </option>
            ))}
        </select>
      </label>
    </>
  );
}
