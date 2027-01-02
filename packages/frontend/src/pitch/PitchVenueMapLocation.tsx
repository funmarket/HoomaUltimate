import { useMemo, useState, type FormEvent } from "react";
import { countryCodeSchema } from "@hooma/contracts/countries";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { usePitchText } from "./use-pitch-text";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { PlaceLocationFields, type PlaceLocationDraft } from "../places/PlaceLocationFields";

type Props = {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
};

function draftOf(place: PublicPlaceSummary): PlaceLocationDraft {
  return {
    address: place.address,
    latitude: place.latitude?.toString() ?? "",
    longitude: place.longitude?.toString() ?? "",
  };
}

/**
 * Pitch entry point for the Place's address and map point. The picker, search, device GPS and
 * address resolution are the shared Global Maps components in PlaceLocationFields; the save goes
 * through the same Places-owned Pitch listing route as Edit Pitch, so there is one persistence path.
 */
export function PitchVenueMapLocation({ place, onSaved }: Props) {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [draft, setDraft] = useState<PlaceLocationDraft>(() => draftOf(place));
  const [countryCode, setCountryCode] = useState<string | null>(place.countryCode);
  const [city, setCity] = useState(place.city ?? "");
  const [houma, setHouma] = useState(place.houma ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  // Bumped after a save so the uncontrolled City/Houma inputs re-seed from the stored values.
  const [readback, setReadback] = useState(0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const optionalText = (name: string) => String(data.get(name) ?? "").trim() || null;
    const coordinates = {
      latitude: draft.latitude.trim() ? Number(draft.latitude) : null,
      longitude: draft.longitude.trim() ? Number(draft.longitude) : null,
    };
    if (
      (coordinates.latitude !== null || coordinates.longitude !== null) &&
      !isGeographicCoordinates(coordinates)
    ) {
      setError("Enter a valid latitude and longitude together, or clear both.");
      return;
    }
    setError("");
    setSaved(false);
    setSaving(true);
    try {
      const updated = await placesApi.updatePitchListing(place.id, {
        address: draft.address.trim(),
        city: optionalText("city"),
        countryCode: countryCodeSchema.safeParse(optionalText("countryCode")).data ?? null,
        houma: optionalText("houma"),
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      });
      // Read back what the server stored, not what was typed.
      setDraft(draftOf(updated));
      setCity(updated.city ?? "");
      setCountryCode(updated.countryCode);
      setHouma(updated.houma ?? "");
      setReadback((version) => version + 1);
      setSaved(true);
      onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save the venue map location"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="pitch-sheet-fields pitch-venue-map-location"
      onSubmit={(event) => void save(event)}
    >
      <PlaceLocationMap place={place} markerSrc="/brand/map-pin-registered-pitch.svg" />
      <PlaceLocationFields
        key={`${place.id}:${readback}`}
        value={draft}
        city={city}
        countryCode={countryCode}
        showCountry
        autoFillGeography
        preserveManualGeography
        preserveLabelOnMove={false}
        onGeographyChange={(next) => {
          setCity(next.city);
          setCountryCode(next.countryCode);
          setHouma(next.houma);
        }}
        plain
        collapsedCoordinates={t("advancedCoordinates")}
        labels={{ houma: t("hoomaNeighborhood") }}
        houma={houma}
        onChange={(next) => {
          setSaved(false);
          setDraft(next);
        }}
      />
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="status" role="status">
          {t("mapLocationSaved")}
        </p>
      ) : null}
      <button type="submit" className="pitch-btn pitch-btn--primary" disabled={saving}>
        {saving ? t("savingPitch") : t("saveMapLocation")}
      </button>
    </form>
  );
}
