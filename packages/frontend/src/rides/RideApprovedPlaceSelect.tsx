import { useEffect, useMemo, useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "../pitch/api";
import { createPlacesApi } from "../places/api";

export type RideApprovedPlaceSource = "places" | "pitches";

/**
 * The approved-place list shared by the Ride destination field and the approved-place selector.
 * It reads the existing public Place list, or the public approved pitch list.
 */
export function useApprovedPlaces(
  source: RideApprovedPlaceSource,
  requireCoordinates = false,
): { readonly places: readonly PublicPlaceSummary[]; readonly loading: boolean } {
  const { transport } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const request =
      source === "pitches"
        ? pitchApi.list().then((pitches) => pitches.map((pitch) => pitch.place))
        : placesApi.list();
    void request
      .then((items) => {
        if (!active) return;
        setPlaces(
          requireCoordinates
            ? items.filter((place) => place.latitude !== null && place.longitude !== null)
            : items,
        );
      })
      .catch(() => {
        if (active) setPlaces([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [placesApi, pitchApi, requireCoordinates, source]);

  return { places, loading };
}

/**
 * The one approved-place selector used for Match Day and HOOMA Places endpoints. Callers store
 * only what their existing contract accepts (a placeId or private coordinates).
 */
export function RideApprovedPlaceSelect({
  source,
  label,
  value,
  requireCoordinates = false,
  onChange,
}: {
  readonly source: RideApprovedPlaceSource;
  readonly label: string;
  readonly value: string;
  readonly requireCoordinates?: boolean;
  readonly onChange: (place: PublicPlaceSummary | null) => void;
}) {
  const { places, loading } = useApprovedPlaces(source, requireCoordinates);
  return (
    <label className="play-field">
      <span>{label}</span>
      <select
        className="play-input"
        value={value}
        required
        onChange={(event) =>
          onChange(places.find((place) => place.id === event.target.value) ?? null)
        }
      >
        <option value="">{loading ? "Loading places..." : "Choose an approved place"}</option>
        {places.map((place) => (
          <option key={place.id} value={place.id}>
            {placeLabel(place)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function placeLabel(place: PublicPlaceSummary): string {
  return [place.name, place.houma, place.city].filter(Boolean).join(" - ");
}
