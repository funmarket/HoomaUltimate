import { useEffect, useMemo, useRef } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { detectedVenueLocation } from "../places/venue-timezone";
import { PitchVenueMapLocation } from "./PitchVenueMapLocation";

/** Initialize an unset venue zone only from the device and a confirmed, compatible country. */
function VenueLocationInitializer({
  place,
  onSaved,
}: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const detected = useMemo(() => detectedVenueLocation(place.countryCode), [place.countryCode]);
  const attempted = useRef<string | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = useRef<string | null>(place.countryCode);
  current.current = place.countryCode;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  useEffect(() => {
    if (place.timezone || !detected || attempted.current === detected.countryCode) return;
    attempted.current = detected.countryCode;
    void createPlacesApi(transport)
      .updateVenueLocation(place.id, { ...detected, onlyIfTimezoneUnset: true })
      .then((location) => {
        if (mounted.current && current.current === detected.countryCode && location.timezone) {
          onSavedRef.current();
        }
      })
      .catch(() => undefined);
  }, [detected, place.id, place.timezone, transport]);
  return null;
}

/** Key the initializer by venue, including management dashboard visits, to prevent stale readback. */
export function PitchVenueLocationInitializer(props: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
}) {
  return <VenueLocationInitializer key={props.place.id} {...props} />;
}

export function PitchVenueLocationEditor({
  place,
  onSaved,
}: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
}) {
  return <PitchVenueMapLocation key={place.id} place={place} onSaved={onSaved} />;
}
