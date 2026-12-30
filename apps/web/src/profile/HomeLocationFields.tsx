import { useMemo, useState } from "react";
import { homeLocationSchema, type HomeLocation } from "@hooma/contracts";
import { COUNTRY_CODES, type CountryCode } from "@hooma/contracts/countries";
import { useProfileText } from "./use-profile-text";
import "./home-location-fields.css";

type LocationDraft = { countryCode: CountryCode | ""; city: string };
const blank: LocationDraft = { countryCode: "", city: "" };

export function useHomeLocationDraft(initial?: HomeLocation | null) {
  const [value, setValue] = useState<LocationDraft>(initial ?? blank);
  return { value, setValue };
}

export function parseHomeLocation(value: LocationDraft) {
  return homeLocationSchema.nullable().safeParse(value.countryCode || value.city ? value : null);
}

export function HomeLocationFields({
  draft,
  disabled,
}: {
  readonly draft: ReturnType<typeof useHomeLocationDraft>;
  readonly disabled: boolean;
}) {
  const { t, language } = useProfileText();
  const [search, setSearch] = useState("");
  const { value, setValue } = draft;
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([language], { type: "region" });
    return COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
      a.name.localeCompare(b.name, language),
    );
  }, [language]);
  const term = search.trim().toLocaleLowerCase(language);
  const options = countries.filter(
    ({ code, name }) =>
      code === value.countryCode ||
      name.toLocaleLowerCase(language).includes(term) ||
      code.toLowerCase() === term,
  );

  return (
    <fieldset className="home-location-fields" disabled={disabled}>
      <legend>{t("homeLocationOptional")}</legend>
      <p className="muted">{t("homeLocationPrivate")}</p>
      <label>
        {t("homeLocationSearchCountry")}
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoComplete="off"
        />
      </label>
      <label>
        {t("homeLocationCountry")}
        <select
          value={value.countryCode}
          autoComplete="country"
          onChange={(event) => {
            setValue({ countryCode: event.target.value as LocationDraft["countryCode"], city: "" });
            setSearch("");
          }}
        >
          <option value="">{t("homeLocationChooseCountry")}</option>
          {options.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {value.countryCode ? (
        <label>
          {t("homeLocationCity")}
          <input
            value={value.city}
            onChange={(event) => setValue({ ...value, city: event.target.value })}
            autoComplete="address-level2"
            maxLength={100}
            required
            dir="auto"
          />
        </label>
      ) : null}
      {value.countryCode ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          onClick={() => {
            setValue(blank);
            setSearch("");
          }}
        >
          {t("homeLocationClear")}
        </button>
      ) : null}
    </fieldset>
  );
}
