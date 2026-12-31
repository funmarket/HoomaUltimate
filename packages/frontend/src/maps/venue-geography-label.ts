import { countryCodeSchema } from "@hooma/contracts/countries";

export function venueGeographyLabel(
  city: string | null | undefined,
  countryCode: string | null | undefined,
  language: string,
) {
  const country = countryCodeSchema.safeParse(countryCode).data;
  return [city, country && new Intl.DisplayNames([language], { type: "region" }).of(country)]
    .filter(Boolean)
    .join(" · ");
}
