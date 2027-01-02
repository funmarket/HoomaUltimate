import { useMemo } from "react";
import { useHoomaFrontend } from "../context";
import { SignedInVenueDirections } from "../maps/SignedInVenueDirections";
import { venueOpenStreetMapHref } from "../places/place-map-location";
import { createPitchApi } from "./api";

export function PitchVenueDirections({
  placeId,
  summaryClassName,
  summary,
  previewShown,
}: {
  readonly placeId: string;
  readonly summaryClassName?: string;
  readonly summary?: string;
  readonly previewShown?: boolean;
}) {
  const { transport } = useHoomaFrontend();
  const source = useMemo(() => createPitchApi(transport), [transport]);
  return (
    <SignedInVenueDirections
      venueId={placeId}
      source={source}
      {...(summaryClassName ? { summaryClassName } : {})}
      {...(summary ? { summary } : {})}
      {...(previewShown ? { previewShown } : {})}
      externalHref={venueOpenStreetMapHref}
      markerSrc="/brand/map-pin-registered-pitch.svg"
    />
  );
}
