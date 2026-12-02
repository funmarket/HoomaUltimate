import type { PublicRideMapLocation } from "@hooma/contracts/rides";

export interface RideDestinationEventReference {
  readonly id: string;
  readonly title: string;
  readonly startsAt: Date;
  readonly status: "PUBLISHED" | "CANCELLED" | "COMPLETED";
}

export interface RideDestinationPlaceReference {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly houma: string | null;
  readonly status: "APPROVED";
}

export interface RideEventReferenceReader {
  resolveRideDestinationEvent(eventId: string): Promise<RideDestinationEventReference | null>;
}

export interface RidePlaceReferenceReader {
  resolveRideDestinationPlace(placeId: string): Promise<RideDestinationPlaceReference | null>;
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
