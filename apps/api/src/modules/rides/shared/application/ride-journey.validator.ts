import { RideError } from "../domain/ride-error.js";
import type {
  RideContext,
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideOfferCreateInput,
  RidePickupInput,
  RidePrivateLocation,
  RideRequestCreateInput,
} from "@hooma/contracts/rides";
import type {
  RideDestinationEventReference,
  RideEventReferenceReader,
  RidePitchEligibilityReader,
  RidePlaceReferenceReader,
} from "./ride-reference.readers.js";

export type RideEventType = RideDestinationEventReference["type"];

/** A pickup or origin after server-side resolution. Only the location and provenance are stored. */
export interface ResolvedRidePickup {
  readonly kind: "NONE" | "MANUAL" | "PLACE" | "EVENT";
  readonly location: RidePrivateLocation | null;
  readonly placeId: string | null;
  readonly eventId: string | null;
  readonly eventType: RideEventType | null;
}

function canonicalPickupLocation(place: {
  readonly name: string;
  readonly address: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
}): RidePrivateLocation | null {
  if (place.latitude === null || place.longitude === null) return null;
  return {
    label: [place.name, place.address].filter(Boolean).join(", ").slice(0, 240),
    latitude: place.latitude,
    longitude: place.longitude,
  };
}

/** The identity a stored ride carries: its Match Day direction and/or its endpoint policy. */
export type RideJourneyIdentity = {
  readonly context: RideContext;
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy?: RideEndpointPolicy | null | undefined;
  readonly destination: RideOfferCreateInput["destination"];
  readonly pickup: RidePickupInput | null;
};

/** Checks the restricted endpoint of a HOOMA Places or Pick Me Up journey. References are already resolved. */
function assertEndpointPolicy(
  policy: RideEndpointPolicy,
  destination: RideOfferCreateInput["destination"],
  pickup: ResolvedRidePickup,
): void {
  if (policy === "HOOMA_PLACE_DESTINATION") {
    if (destination.type === "CUSTOM") {
      throw new RideError(
        "RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE",
        "A Ride To HOOMA Places destination must be an approved HOOMA place or a published Event",
      );
    }
    return;
  }
  if (policy === "HOOMA_PLACE_PICKUP") {
    if ((pickup.kind === "PLACE" && pickup.placeId !== null) || pickup.kind === "EVENT") return;
    throw new RideError(
      "RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE",
      "A Pick Up From HOOMA Places pickup must be an approved HOOMA place or a published Event",
    );
  }
  // CURRENT_LOCATION_PICKUP: a private device point. The server cannot prove GPS provenance from
  // coordinates, so this enforces the policy's shape only; the device flow is client policy.
  if (pickup.kind !== "MANUAL" || !pickup.location) {
    throw new RideError(
      "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
      "A Pick Me Up pickup must be the requester's current location with map coordinates",
    );
  }
}

function matchDayDestinationError(): RideError {
  return new RideError(
    "RIDE_MATCH_DAY_DESTINATION_NOT_ELIGIBLE",
    "To The Game destination must be a published Watch football Event, a HOOMA pitch, or a stadium with confirmed coordinates",
  );
}

function matchDayPickupError(): RideError {
  return new RideError(
    "RIDE_MATCH_DAY_PICKUP_NOT_ELIGIBLE",
    "Off The Game pickup must be a HOOMA pitch, a published Watch football Event, or a stadium with confirmed coordinates",
  );
}

/**
 * The one authority for journey identity on Offers and Requests: destination and pickup
 * resolution against HOOMA Places and Events, Match Day direction and endpoint policy.
 * It decides nothing about who may write a ride; the Offer and Request services call it.
 */
export class RideJourneyValidator {
  constructor(
    private readonly events: RideEventReferenceReader,
    private readonly places: RidePlaceReferenceReader,
    private readonly pitches: RidePitchEligibilityReader,
  ) {}

  async validateDestination(
    destination: RideOfferCreateInput["destination"] | RideRequestCreateInput["destination"],
  ): Promise<{ readonly eventType: RideEventType | null }> {
    if (destination.type === "EVENT") {
      const event = await this.events.resolveRideDestinationEvent(destination.eventId);
      if (!event || event.status !== "PUBLISHED") {
        throw new RideError(
          "RIDE_DESTINATION_EVENT_NOT_FOUND",
          "Published Ride destination Event not found",
        );
      }
      return { eventType: event.type };
    }

    if (destination.type === "PLACE") {
      const place = await this.places.resolveRideDestinationPlace(destination.placeId);
      if (!place) {
        throw new RideError(
          "RIDE_DESTINATION_PLACE_NOT_FOUND",
          "Approved Ride destination Place not found",
        );
      }
    }
    return { eventType: null };
  }

  /**
   * Resolves a pickup or origin to its canonical private location. A Place or Event reference
   * is resolved server-side from its canonical map point; a manual location is used as given.
   */
  async resolvePickup(pickup: RidePickupInput | null | undefined): Promise<ResolvedRidePickup> {
    if (pickup === null || pickup === undefined) {
      return { kind: "NONE", location: null, placeId: null, eventId: null, eventType: null };
    }
    if (!("type" in pickup)) {
      return { kind: "MANUAL", location: pickup, placeId: null, eventId: null, eventType: null };
    }
    if (pickup.type === "PLACE") {
      const place = await this.places.resolveRideDestinationPlace(pickup.placeId);
      if (!place) {
        throw new RideError("RIDE_PICKUP_PLACE_NOT_FOUND", "Approved Ride pickup Place not found");
      }
      const location = canonicalPickupLocation(place);
      if (!location) {
        throw new RideError(
          "RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES",
          "Ride pickup Place has no map point",
        );
      }
      return { kind: "PLACE", location, placeId: place.id, eventId: null, eventType: null };
    }
    const event = await this.events.resolveRideDestinationEvent(pickup.eventId);
    if (!event || event.status !== "PUBLISHED") {
      throw new RideError("RIDE_PICKUP_EVENT_NOT_FOUND", "Published Ride pickup Event not found");
    }
    const location = event.venue ? canonicalPickupLocation(event.venue) : null;
    if (!location) {
      throw new RideError(
        "RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES",
        "Ride pickup Event has no venue map point",
      );
    }
    return { kind: "EVENT", location, placeId: null, eventId: event.id, eventType: event.type };
  }

  /**
   * Validates an edit against the stored journey. A ride bound to a Match Day leg or an endpoint
   * policy is always re-validated in full, so a stored endpoint that has since become ineligible
   * cannot be kept. Ordinary rides validate only what the edit changes.
   */
  async checkJourneyUpdate(
    state: RideJourneyIdentity,
    change: {
      readonly context: RideContext | undefined;
      readonly destination: RideOfferCreateInput["destination"] | undefined;
      readonly pickup: RidePickupInput | null | undefined;
    },
  ): Promise<ResolvedRidePickup | null> {
    const endpointPolicy = state.endpointPolicy ?? null;
    const bound = state.matchDayLeg !== null || endpointPolicy !== null;
    const context = change.context ?? state.context;
    if (state.matchDayLeg && context !== "MATCHDAY") {
      throw new RideError(
        "RIDE_MATCH_DAY_LEG_IMMUTABLE",
        "A Match Day journey direction cannot be removed or moved to another context",
      );
    }
    if (endpointPolicy && context !== "GENERAL") {
      throw new RideError(
        "RIDE_ENDPOINT_POLICY_IMMUTABLE",
        "A HOOMA Places or Pick Me Up journey cannot change its context",
      );
    }
    const destination = change.destination ?? state.destination;
    let destinationEventType: RideEventType | null = null;
    if (change.destination !== undefined || bound) {
      destinationEventType = (await this.validateDestination(destination)).eventType;
    }
    if (change.pickup === undefined && !bound) return null;
    const pickup = await this.resolvePickup(
      change.pickup === undefined ? state.pickup : change.pickup,
    );
    await this.assertJourney({
      context,
      matchDayLeg: state.matchDayLeg,
      endpointPolicy,
      destination,
      destinationEventType,
      pickup,
    });
    return pickup;
  }

  /**
   * The one authority for journey identity on creation and edit. matchDayLeg owns Match Day
   * direction; endpointPolicy owns the endpoint restrictions it cannot express. They never coexist.
   * Endpoints arrive already resolved: Place and Event references were checked for approval,
   * publication and coordinates by validateDestination and resolvePickup.
   */
  async assertJourney(journey: {
    readonly context: RideContext;
    readonly matchDayLeg: RideMatchDayLeg | null;
    readonly endpointPolicy: RideEndpointPolicy | null;
    readonly destination: RideOfferCreateInput["destination"];
    readonly destinationEventType: RideEventType | null;
    readonly pickup: ResolvedRidePickup;
  }): Promise<void> {
    if (journey.matchDayLeg && journey.endpointPolicy) {
      throw new RideError(
        "RIDE_JOURNEY_CONFLICT",
        "A Match Day direction and an endpoint policy cannot be combined",
      );
    }
    if (journey.endpointPolicy) {
      if (journey.context !== "GENERAL") {
        throw new RideError(
          "RIDE_ENDPOINT_POLICY_CONTEXT_REQUIRED",
          "A HOOMA Places or Pick Me Up journey applies only to ordinary GENERAL requests",
        );
      }
      assertEndpointPolicy(journey.endpointPolicy, journey.destination, journey.pickup);
      return;
    }
    if (journey.matchDayLeg) {
      await this.assertMatchDayJourney({
        context: journey.context,
        leg: journey.matchDayLeg,
        destination: journey.destination,
        destinationEventType: journey.destinationEventType,
        pickup: journey.pickup,
      });
    }
  }

  /** Enforces the endpoint rules of a Match Day journey on the endpoint each direction restricts. */
  private async assertMatchDayJourney(journey: {
    readonly context: RideContext;
    readonly leg: RideMatchDayLeg;
    readonly destination: RideOfferCreateInput["destination"];
    readonly destinationEventType: RideEventType | null;
    readonly pickup: ResolvedRidePickup;
  }): Promise<void> {
    if (journey.context !== "MATCHDAY") {
      throw new RideError(
        "RIDE_MATCH_DAY_CONTEXT_REQUIRED",
        "A Match Day journey direction applies only to Match Day rides",
      );
    }
    if (journey.leg === "TO_GAME") {
      const destination = journey.destination;
      if (destination.type === "EVENT") {
        if (journey.destinationEventType !== "WATCH") {
          throw matchDayDestinationError();
        }
        return;
      }
      if (destination.type === "PLACE") {
        await this.requirePitchPlace(destination.placeId, matchDayDestinationError);
        return;
      }
      if (destination.latitude == null || destination.longitude == null) {
        throw new RideError(
          "RIDE_MATCH_DAY_COORDINATES_REQUIRED",
          "A stadium destination requires confirmed map coordinates",
        );
      }
      return;
    }

    const pickup = journey.pickup;
    if (pickup.kind === "NONE") {
      throw new RideError(
        "RIDE_MATCH_DAY_PICKUP_REQUIRED",
        "An Off The Game pickup requires a HOOMA pitch or a stadium with confirmed map coordinates",
      );
    }
    if (pickup.kind === "PLACE" && pickup.placeId !== null) {
      await this.requirePitchPlace(pickup.placeId, matchDayPickupError);
      return;
    }
    if (pickup.kind === "EVENT") {
      if (pickup.eventType !== "WATCH") throw matchDayPickupError();
      return;
    }
    if (!pickup.location) {
      throw new RideError(
        "RIDE_MATCH_DAY_COORDINATES_REQUIRED",
        "A stadium pickup requires confirmed map coordinates",
      );
    }
  }

  private async requirePitchPlace(placeId: string, error: () => RideError): Promise<void> {
    const pitches = await this.pitches.filterApprovedPitchPlaceIds([placeId]);
    if (!pitches.has(placeId)) throw error();
  }
}
