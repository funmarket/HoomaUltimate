import { useEffect, useMemo, useRef } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { detectedVenueLocation } from "../places/venue-timezone";
import { PitchVenueMapLocation } from "./PitchVenueMapLocation";

/**
 * Venue map location plus the internal venue time zone. The time zone is never edited by a person:
 * it is detected from the device and stored once in the background, and any stored value is left
 * exactly as it is. Failure to detect never blocks anything.
 */
export function usePitchVenueLocationInitialization(
  place: PublicPlaceSummary,
  onSaved: () => void,
) {
  const { transport } = useHoomaFrontend();
  const detected = useMemo(detectedVenueLocation, []);
  const attemptedFor = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Automatic detection only ever fills a venue that has neither value; a partly configured venue
  // is left exactly as stored.
  const unconfigured = !place.countryCode && !place.timezone;

  // Background initialization, once per venue. onlyIfUnset makes the server write atomically: if any
  // session already configured the venue nothing changes and the stored values come back. A saved
  // Place.timezone is never replaced by a device, so a travelling owner cannot overwrite it.
  useEffect(() => {
    if (!unconfigured || attemptedFor.current === place.id) return;
    attemptedFor.current = place.id;
    if (!detected) return;
    void (async () => {
      try {
        const location = await createPlacesApi(transport).updateVenueLocation(place.id, {
          countryCode: detected.countryCode,
          timezone: detected.timezone,
          onlyIfUnset: true,
        });
        if (!mounted.current) return;
        // Whatever the server holds is authoritative; refresh the parent whenever it differs from
        // what the parent was showing, including a zone another session already saved.
        if (location.countryCode !== place.countryCode || location.timezone !== place.timezone) {
          onSaved();
        }
      } catch {
        // Silent by design: the venue stays unset and nothing else is affected.
      }
    })();
    // Reads only stable props; the guard above makes this run once per venue.
  }, [unconfigured, detected, place.id]);
}

/** The Location section: address and map position through the shared Global Maps picker. */
export function PitchVenueLocationEditor({
  place,
  onSaved,
}: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
}) {
  return <PitchVenueMapLocation key={place.id} place={place} onSaved={onSaved} />;
}

function VenueLocationInitializer({
  place,
  onSaved,
}: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
}) {
  usePitchVenueLocationInitialization(place, onSaved);
  return null;
}

/**
 * Mounted by Manage Pitch for verified owners so initialization never waits for a section. Keyed by
 * venue, so a pending write can never report into another venue's page.
 */
export function PitchVenueLocationInitializer(props: {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
}) {
  return <VenueLocationInitializer key={props.place.id} {...props} />;
}
