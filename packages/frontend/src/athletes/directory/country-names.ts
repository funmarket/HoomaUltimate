import { COUNTRY_CODES, type CountryCode } from "@hooma/contracts/countries";

const names = new Intl.DisplayNames(["en"], { type: "region" });

export const countryName = (code: CountryCode | null) => (code ? (names.of(code) ?? code) : null);

/** Every country by its name, for a chooser. */
export const COUNTRIES = COUNTRY_CODES.map((code) => ({
  value: code,
  label: countryName(code)!,
})).sort((one, other) => one.label.localeCompare(other.label, "en"));
