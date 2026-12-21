import { useMemo } from "react";
import { useHoomaFrontend } from "../context";
import { SignedInVenueDirections } from "../maps/SignedInVenueDirections";
import { venueOpenStreetMapHref } from "../places/place-map-location";
import { createGearUpApi } from "./api";

export function GearUpShopVenueDirections({ placeId }: { readonly placeId: string }) {
  const { transport } = useHoomaFrontend();
  const source = useMemo(() => createGearUpApi(transport), [transport]);
  return (
    <SignedInVenueDirections
      venueId={placeId}
      source={source}
      externalHref={venueOpenStreetMapHref}
      markerSrc="/brand/map-pin-gearup.svg"
    />
  );
}
