import type { PublicEvent } from "@hooma/contracts/events";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import type { RidePrivateLocation } from "@hooma/contracts/rides";

/** The one pickup mode in effect: an approved Place, a published Event, or a private point. */
export type PickupMode = "PLACE" | "EVENT" | "MANUAL";

/** A HOOMA place used as a pickup: its name, address and map point become the private pickup contract. */
export function pickupFromPlace(place: PublicPlaceSummary | null): {
  readonly areaLabel: string;
  readonly location: RidePrivateLocation | null;
} {
  if (!place || place.latitude === null || place.longitude === null) {
    return { areaLabel: "", location: null };
  }
  return {
    areaLabel: place.houma ?? place.city ?? place.name,
    location: {
      label: [place.name, place.address].filter(Boolean).join(", ").slice(0, 240),
      latitude: place.latitude,
      longitude: place.longitude,
    },
  };
}

/** A published Event's public area: its venue's HOOMA or city, else its venue name, else its title. */
export function eventAreaLabel(eventItem: PublicEvent): string {
  return eventItem.place?.houma ?? eventItem.place?.city ?? eventItem.venueName ?? eventItem.title;
}
