import type { AthletesSport } from "@hooma/contracts/athletes";
import { geographicDistanceKm } from "@hooma/contracts/geolocation/coordinates";

export const GEAR_UP_SPORT_LABELS: Readonly<Record<AthletesSport, string>> = {
  CYCLING: "Cycling",
  RUNNING: "Running",
  SWIMMING: "Swimming",
  FOOTBALL: "Football",
  BASKETBALL: "Basketball",
  TENNIS: "Tennis",
  PADEL: "Padel",
  GYM_FITNESS: "Gym & Fitness",
  OTHER: "Other",
};

/** Display-only distance; the server order is authoritative. */
export function distanceLabel(
  from: { readonly latitude: number; readonly longitude: number } | null | undefined,
  to: { readonly latitude: number | null; readonly longitude: number | null },
): string | null {
  if (!from || to.latitude == null || to.longitude == null) return null;
  const km = geographicDistanceKm(from, { latitude: to.latitude, longitude: to.longitude });
  return km < 100 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}
