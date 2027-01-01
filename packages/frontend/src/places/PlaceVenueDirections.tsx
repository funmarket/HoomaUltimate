import { useMemo, type ReactNode } from "react";
import { useHoomaFrontend } from "../context";
import { SignedInVenueDirections } from "../maps/SignedInVenueDirections";
import type { VenueDirectionsLabels } from "../maps/VenueDirections";
import { createPlacesApi } from "./api";
import { venueOpenStreetMapHref } from "./place-map-location";

export function PlaceVenueDirections({
  placeId,
  summary,
  summaryClassName,
  labels,
  previewShown,
}: {
  readonly placeId: string;
  readonly summary?: ReactNode;
  readonly summaryClassName?: string;
  readonly labels?: VenueDirectionsLabels;
  readonly previewShown?: boolean;
}) {
  const { transport } = useHoomaFrontend();
  const source = useMemo(() => createPlacesApi(transport), [transport]);
  return (
    <SignedInVenueDirections
      venueId={placeId}
      source={source}
      externalHref={venueOpenStreetMapHref}
      markerSrc="/brand/map-pin-places.svg"
      {...(summary === undefined ? {} : { summary })}
      {...(summaryClassName === undefined ? {} : { summaryClassName })}
      {...(labels === undefined ? {} : { labels })}
      {...(previewShown === undefined ? {} : { previewShown })}
    />
  );
}
