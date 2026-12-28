import type { GearUpProduct } from "@hooma/contracts/gear-up";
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
  BADMINTON: "Badminton",
  HANDBALL: "Handball",
  GYM_FITNESS: "Gym & Fitness",
  BOXING: "Boxing",
  MMA: "MMA",
  DANCE: "Dance",
  ESPORTS: "Esports",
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

export function priceLabel(product: Pick<GearUpProduct, "price" | "currency">): string {
  if (product.price == null) return "Ask shop for current price";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: product.currency,
      maximumFractionDigits: 2,
    }).format(product.price);
  } catch {
    // A stored code the runtime does not recognise must not break the page.
    return `${product.price} ${product.currency}`;
  }
}

/**
 * Identity of a nearby search position: coordinates rounded to about 110 m. A new accepted
 * position beyond that starts a new distance-ordered query (and a new cursor); a jitter inside it
 * does not. Kept in memory only; it is never logged, stored or put in a URL.
 */
export function nearbyPositionKey(
  point: { readonly latitude: number; readonly longitude: number } | null,
): string {
  return point ? `${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}` : "";
}
