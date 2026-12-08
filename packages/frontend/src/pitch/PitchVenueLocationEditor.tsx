import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { detectedVenueLocation } from "../places/venue-timezone";
import { isIanaTimezone, supportedTimeZones } from "../time/device-timezone";
import { PitchVenueMapLocation } from "./PitchVenueMapLocation";

type Props = {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
};

/**
 * Venue map location plus the venue time zone. The time zone is internal: it is detected from the
 * device and stored in the background, and only an exceptional correction is reachable, behind a
 * collapsed advanced section. Failure to detect never blocks anything. Keyed by venue so no state,
 * pending request or initialization attempt ever carries over to another venue.
 */
export function PitchVenueLocationEditor(props: Props) {
  return <VenueLocationEditor key={props.place.id} {...props} />;
}

function VenueLocationEditor({ place, onSaved }: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const [countryCode, setCountryCode] = useState(place.countryCode ?? "");
  const [timezone, setTimezone] = useState(place.timezone ?? "");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const zones = useMemo(supportedTimeZones, []);
  const detected = useMemo(detectedVenueLocation, []);
  // What is stored for the venue: seeded from the Place and refreshed by every save and reload.
  const [stored, setStored] = useState({ country: place.countryCode, zone: place.timezone });
  useEffect(
    () => setStored({ country: place.countryCode, zone: place.timezone }),
    [place.countryCode, place.timezone],
  );
  const autoAttempted = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Automatic detection only ever fills a venue that has neither value; a partly configured venue
  // is left exactly as stored.
  const unconfigured = !stored.country && !stored.zone;
  // Aliases such as Asia/Calcutta are valid even when the runtime's list names only the canonical form.
  const zoneUnknown = timezone.trim() !== "" && !isIanaTimezone(timezone.trim());

  // Background initialization, once per venue. onlyIfUnset makes the server write atomically: if any
  // session already configured the venue nothing changes and the stored values come back, which are
  // adopted here and reported to the parent. A saved Place.timezone is never replaced by a device,
  // so a travelling owner cannot overwrite it.
  useEffect(() => {
    if (!unconfigured || autoAttempted.current) return;
    autoAttempted.current = true;
    if (!detected) return;
    void (async () => {
      try {
        const location = await createPlacesApi(transport).updateVenueLocation(place.id, {
          countryCode: detected.countryCode,
          timezone: detected.timezone,
          onlyIfUnset: true,
        });
        // The venue may have changed or the page closed while this was in flight.
        if (!mounted.current) return;
        setCountryCode(location.countryCode ?? "");
        setTimezone(location.timezone ?? "");
        setStored({ country: location.countryCode, zone: location.timezone });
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
  }, [unconfigured, detected]);

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const location = await createPlacesApi(transport).updateVenueLocation(place.id, {
        countryCode: countryCode.trim() ? countryCode.trim().toUpperCase() : null,
        timezone: timezone.trim() || null,
      });
      if (!mounted.current) return;
      setCountryCode(location.countryCode ?? "");
      setTimezone(location.timezone ?? "");
      setStored({ country: location.countryCode, zone: location.timezone });
      setNotice("Saved.");
      onSaved();
    } catch (reason) {
      if (mounted.current) setError(protectedError(reason, "Unable to save venue location"));
    } finally {
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <>
      <PitchVenueMapLocation place={place} onSaved={onSaved} />
      <section className="pitch-venue-advanced" aria-label="Advanced venue settings">
        <button
          type="button"
          id="pitch-venue-location-title"
          className="hooma-outline-control hooma-action"
          aria-expanded={advancedOpen}
          aria-controls="pitch-venue-location-advanced"
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          Advanced: venue time zone
        </button>
        {advancedOpen ? (
          <div id="pitch-venue-location-advanced">
            <p className="muted">
              HOOMA sets this automatically. Change it only if the venue is in another country than
              the one detected. Bookings and opening hours use the venue&apos;s own time zone.
            </p>
            <div>
              <label className="hooma-field">
                <span>Country code</span>
                <input
                  autoComplete="country"
                  maxLength={2}
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
                  placeholder="TN"
                />
              </label>
              <label className="hooma-field">
                <span>IANA time zone</span>
                <input
                  autoComplete="off"
                  list="pitch-venue-time-zones"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  placeholder="Africa/Tunis"
                />
                <datalist id="pitch-venue-time-zones">
                  {zones.map((zone) => (
                    <option key={zone} value={zone} />
                  ))}
                </datalist>
              </label>
            </div>
            {zoneUnknown ? (
              <p className="error" role="alert">
                This is not a recognised IANA time zone.
              </p>
            ) : null}
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              onClick={() => void save()}
              disabled={saving || zoneUnknown}
            >
              {saving ? "Saving…" : "Save"}
            </button>
            {notice ? (
              <p className="status" role="status">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}
