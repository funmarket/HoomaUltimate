import type { PublicRideMapLocation } from "@hooma/contracts/rides";

/** A canonical HOOMA Place used as a Ride venue. Coordinates are null when not mapped. */
export interface RideCanonicalPlaceReference {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
}

export interface RideDestinationEventReference {
  readonly id: string;
  readonly title: string;
  readonly startsAt: Date;
  readonly status: "PUBLISHED" | "CANCELLED" | "COMPLETED";
  readonly type: "PLAY" | "WATCH";
  /** The event's canonical venue, present only when that Place is approved and unarchived. */
  readonly venue: RideCanonicalPlaceReference | null;
}

export interface RideDestinationPlaceReference {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly city: string | null;
  readonly houma: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly status: "APPROVED";
}

export interface RideEventReferenceReader {
  resolveRideDestinationEvent(eventId: string): Promise<RideDestinationEventReference | null>;
}

export interface RidePlaceReferenceReader {
  resolveRideDestinationPlace(placeId: string): Promise<RideDestinationPlaceReference | null>;
}

/**
 * Narrow Pitch-owned eligibility read. Ride asks which of the given approved Places are
 * registered football pitches; it never reads Pitch capability tables itself.
 */
export interface RidePitchEligibilityReader {
  filterApprovedPitchPlaceIds(placeIds: readonly string[]): Promise<ReadonlySet<string>>;
}

export interface RideDestinationMapLocationReader {
  resolvePublicRideDestinationMapLocation(
    offerId: string,
  ): Promise<RidePublicDestinationMapData | null>;
}

export interface RidePublicDestinationMapData {
  readonly destinationLabel: string | null;
  readonly originAreaLabel: string;
  readonly searchText: string | null;
  readonly location: PublicRideMapLocation | null;
}
