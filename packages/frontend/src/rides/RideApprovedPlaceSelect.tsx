import { useEffect, useMemo, useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "../pitch/api";
import { createPlacesApi } from "../places/api";

export type RideApprovedPlaceSource = "places" | "pitches";

/**
 * The one approved-place selector used for Ride destinations and pickups. It reads the existing
 * public Place list, or the public approved pitch list, and emits the canonical Place summary.
 * Callers store only what their existing contract accepts (a placeId or private coordinates).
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

  return (
    <label className="ride-field">
      <span>{label}</span>
      <select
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

function placeLabel(place: PublicPlaceSummary): string {
  return [place.name, place.houma, place.city].filter(Boolean).join(" - ");
}
