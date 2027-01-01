import { useCallback, type ReactNode } from "react";
import type { DirectionsVenue, DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { offerRoutingToSignedIn, routeOrUnavailableWhenSignedOut } from "./guest-safe-directions";
import { VenueDirections, type VenueDirectionsLabels } from "./VenueDirections";

/** A domain's two directions reads for its own public venue (public venue read, member route). */
export interface VenueDirectionsSource {
  directionsVenue(venueId: string, signal: AbortSignal): Promise<DirectionsVenue | null>;
  drivingDirections(
    venueId: string,
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ): Promise<DrivingDirectionsResult>;
}

/**
 * The shared "Venue map and directions" control for a domain whose venue is public but whose
 * routing is a signed-in capability. A guest keeps the map and GPS-first journey and is never
 * asked for location just to receive a predictable 401. The calling domain supplies its own
 * reads; this component owns no business rules.
 */
export function SignedInVenueDirections({
  venueId,
  source,
  externalHref,
  markerSrc,
  summary,
  summaryClassName,
  labels,
  previewShown,
}: {
  readonly venueId: string;
  readonly source: VenueDirectionsSource;
  readonly externalHref: (venue: DirectionsVenue) => string;
  readonly markerSrc?: string;
  readonly summary?: ReactNode;
  readonly summaryClassName?: string;
  readonly labels?: VenueDirectionsLabels;
  readonly previewShown?: boolean;
}) {
  const { api: hoomaApi } = useHoomaFrontend();
  const load = useCallback(
    async (signal: AbortSignal): Promise<DirectionsVenue | null> => {
      const venue = await source.directionsVenue(venueId, signal);
      if (!venue?.routingAvailable) return venue;
      const signedIn = await hoomaApi.identity
        .meOptional()
        .then((me) => me !== null)
        .catch(() => false);
      return offerRoutingToSignedIn(venue, signedIn);
    },
    [source, hoomaApi, venueId],
  );
  const routeFrom = useCallback(
    (origin: GeographicCoordinates, signal: AbortSignal) =>
      routeOrUnavailableWhenSignedOut(() => source.drivingDirections(venueId, origin, signal)),
    [source, venueId],
  );
  return (
    <VenueDirections
      key={venueId}
      summary={summary ?? "Venue map and directions"}
      summaryClassName={summaryClassName}
      labels={labels}
      {...(previewShown === undefined ? {} : { previewShown })}
      load={load}
      routeFrom={routeFrom}
      externalHref={externalHref}
      markerSrc={markerSrc}
    />
  );
}
