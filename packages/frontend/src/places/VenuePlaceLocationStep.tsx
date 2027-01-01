import { useId, useMemo, useState, Suspense } from "react";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { COUNTRY_CODES } from "@hooma/contracts/countries";
import { geographyFromCandidate } from "../maps/venue-geography";
import { PlaceMapPicker, type PlaceLocationDraft } from "./PlaceLocationFields";
import { useVenuesText } from "../venues/use-venues-text";

export type VenuePlaceGeography = { city: string; countryCode: string; houma: string };

export function VenuePlaceLocationStep({
  active,
  name,
  onName,
  location,
  onLocation,
  geography,
  onGeography,
}: {
  readonly active: boolean;
  readonly name: string;
  readonly onName: (value: string) => void;
  readonly location: PlaceLocationDraft;
  readonly onLocation: (value: PlaceLocationDraft) => void;
  readonly geography: VenuePlaceGeography;
  readonly onGeography: (value: VenuePlaceGeography) => void;
}) {
  const { t, language } = useVenuesText();
  const { t: playText } = useHoomaTranslation("play");
  const [typedCountry, setTypedCountry] = useState<string | null>(null);
  const listId = useId();
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([language], { type: "region" });
    return COUNTRY_CODES.map((code) => ({ code, label: names.of(code) ?? code })).sort((a, b) =>
      a.label.localeCompare(b.label, language),
    );
  }, [language]);
  const countryText =
    typedCountry ?? countries.find(({ code }) => code === geography.countryCode)?.label ?? "";
  function editAddress(address: string) {
    onLocation(
      address.trim() !== location.address.trim() && !location.pinUnnamed
        ? { address, latitude: "", longitude: "" }
        : { ...location, address },
    );
    if (address.trim() !== location.address.trim() && !location.pinUnnamed) {
      onGeography({ city: "", countryCode: "", houma: "" });
      setTypedCountry(null);
    }
  }
  const geographyFields = (
    <div className="venue-prototype-fields">
      <div className="venue-prototype-pair">
        <label className="venue-prototype-field">
          <span>{t("city")}</span>
          <input
            name="city"
            required
            value={geography.city}
            placeholder={t("city")}
            maxLength={100}
            onChange={(e) => onGeography({ ...geography, city: e.currentTarget.value })}
          />
        </label>
        <label className="venue-prototype-field">
          <span>{t("country")}</span>
          <input
            list={listId}
            required
            placeholder={t("country")}
            value={countryText}
            onChange={(e) => {
              const value = e.currentTarget.value;
              const selected = countries.find(
                (c) =>
                  c.label.toLocaleLowerCase(language) ===
                    value.trim().toLocaleLowerCase(language) ||
                  c.code.toLowerCase() === value.trim().toLowerCase(),
              );
              setTypedCountry(selected ? null : value);
              onGeography({ ...geography, countryCode: selected?.code ?? "" });
            }}
          />
          <datalist id={listId}>
            {countries.map((c) => (
              <option key={c.code} value={c.label} />
            ))}
          </datalist>
        </label>
      </div>
      <input
        className="venues-validity"
        required
        tabIndex={-1}
        aria-label={t("country")}
        value={geography.countryCode}
        onChange={() => undefined}
      />
      <label className="venue-prototype-field">
        <span>{t("venueNeighborhood")}</span>
        <input
          name="houma"
          value={geography.houma}
          maxLength={100}
          placeholder={t("venueNeighborhoodHint")}
          onChange={(e) => onGeography({ ...geography, houma: e.currentTarget.value })}
        />
      </label>
    </div>
  );
  const addressFallback = (
    <>
      <label className="venue-prototype-field">
        <span>{t("venueStreet")}</span>
        <input
          name="address"
          required
          minLength={3}
          maxLength={300}
          value={location.address}
          placeholder={t("venueStreetHint")}
          onChange={(e) => editAddress(e.currentTarget.value)}
        />
      </label>
      {geographyFields}
    </>
  );
  return (
    <div className="venue-prototype-fields">
      <label className="venue-prototype-field">
        <span>{t("venueName")}</span>
        <input
          required
          minLength={2}
          maxLength={160}
          value={name}
          placeholder={t("venueNameHint")}
          onChange={(e) => onName(e.currentTarget.value)}
        />
      </label>
      {active ? (
        <Suspense fallback={addressFallback}>
          <PlaceMapPicker
            presentation="full"
            value={location}
            autoFillGeography
            preserveLabelOnMove={false}
            flowAddressField={{
              name: "address",
              label: t("venueStreet"),
              placeholder: t("venueStreetHint"),
              value: location.address,
              required: true,
              minLength: 3,
              onType: editAddress,
              text: {
                searching: playText("playVenueSearching"),
                locating: playText("playVenueLocating"),
                lookingUp: playText("playVenueLookingUp"),
                noResults: playText("playVenueNoResults"),
                locationFailed: playText("playVenueLocationFailed"),
                useCurrentLocation: playText("playVenueUseLocation"),
              },
              children: geographyFields,
            }}
            onConfirm={(draft, candidate) => {
              onLocation(draft);
              if (candidate !== undefined) {
                onGeography(geographyFromCandidate(candidate));
                setTypedCountry(null);
              }
            }}
            onCancel={() => undefined}
          />
        </Suspense>
      ) : (
        addressFallback
      )}
    </div>
  );
}
