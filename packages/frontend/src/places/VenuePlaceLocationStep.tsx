import { Map, Navigation } from "lucide-react";
import { useId, useMemo, useState, Suspense } from "react";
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
  const [mode, setMode] = useState<"full" | "gps-first" | null>(null);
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
      <div className="venue-prototype-pair venue-prototype-map-actions">
        <button
          type="button"
          className="venue-prototype-outline"
          aria-expanded={mode === "gps-first"}
          onClick={() => setMode(mode === "gps-first" ? null : "gps-first")}
        >
          <Navigation size={18} aria-hidden="true" />
          {t("venueUseGps")}
        </button>
        <button
          type="button"
          className="venue-prototype-outline"
          aria-expanded={mode === "full"}
          onClick={() => setMode(mode === "full" ? null : "full")}
        >
          <Map size={18} aria-hidden="true" />
          {t("venueChooseMap")}
        </button>
      </div>
      <p className="venue-prototype-note">{t("venueGpsNote")}</p>
      {active && mode ? (
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <PlaceMapPicker
            key={mode}
            presentation={mode}
            value={location}
            autoFillGeography
            preserveLabelOnMove={false}
            onConfirm={(draft, candidate) => {
              onLocation(draft);
              if (candidate !== undefined) {
                onGeography(geographyFromCandidate(candidate));
                setTypedCountry(null);
              }
              setMode(null);
            }}
            onCancel={() => setMode(null)}
          />
        </Suspense>
      ) : null}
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
}
