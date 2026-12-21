import { useMemo } from "react";
import { useHoomaFrontend } from "../context";
import { SignedInVenueDirections } from "../maps/SignedInVenueDirections";
import { createPlacesApi } from "./api";
import { venueOpenStreetMapHref } from "./place-map-location";

export function PlaceVenueDirections({ placeId }: { readonly placeId: string }) {
  const { transport } = useHoomaFrontend();
  const source = useMemo(() => createPlacesApi(transport), [transport]);
  return (
    <SignedInVenueDirections
      venueId={placeId}
      source={source}
      externalHref={venueOpenStreetMapHref}
      markerSrc="/brand/map-pin-places.svg"
    />
  );
}
