import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { PitchVenueMapLocation } from "./PitchVenueMapLocation";
import { isIanaTimezone } from "../time/device-timezone";
import { countryForTimeZone, detectedDeviceTimeZone, supportedTimeZones } from "./pitch-timezones";

type Props = {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
};

export function PitchVenueLocationEditor({ place, onSaved }: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const [countryCode, setCountryCode] = useState(place.countryCode ?? "");
  const [timezone, setTimezone] = useState(place.timezone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const zones = useMemo(supportedTimeZones, []);
  const device = useMemo(detectedDeviceTimeZone, []);
  const deviceCountry = useMemo(() => (device ? countryForTimeZone(device) : null), [device]);
  // What is stored for the venue: seeded from the Place and refreshed by every save and reload.
  const [stored, setStored] = useState({ country: place.countryCode, zone: place.timezone });
  useEffect(
    () => setStored({ country: place.countryCode, zone: place.timezone }),
    [place.countryCode, place.timezone],
  );
  const isSet = Boolean(stored.country && stored.zone);
  // Automatic detection only ever fills a venue that has neither value. A partly configured venue
  // (one value present) is left exactly as stored and the owner completes it deliberately.
  const unconfigured = !stored.country && !stored.zone;
  // Correction stays tucked away once a zone is saved; it opens by itself only when detection
  // could not fill the venue in.
  const [correcting, setCorrecting] = useState(false);
  const autoAttempted = useRef(false);
  // Aliases such as Asia/Calcutta are valid even when the runtime's list names only the canonical form.
  const zoneUnknown = timezone.trim() !== "" && !isIanaTimezone(timezone.trim());

  async function persist(nextCountry: string, nextZone: string, message: string) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const api = createPlacesApi(transport);
      const location = await api.updateVenueLocation(place.id, {
        countryCode: nextCountry.trim() ? nextCountry.trim().toUpperCase() : null,
        timezone: nextZone.trim() || null,
      });
      setCountryCode(location.countryCode ?? "");
      setTimezone(location.timezone ?? "");
      setStored({ country: location.countryCode, zone: location.timezone });
      setCorrecting(false);
      setNotice(message);
      onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save venue location"));
      setCorrecting(true);
    } finally {
      setSaving(false);
    }
  }

  // Fill an unset venue from this device once. A saved Place.timezone is never touched here, so a
  // travelling owner or a new device cannot overwrite the venue's own zone.
  useEffect(() => {
    if (!unconfigured || autoAttempted.current) return;
    autoAttempted.current = true;
    if (!device || !deviceCountry) return;
    void (async () => {
      // onlyIfUnset makes the server write atomically: if any session already configured the
      // venue, nothing changes and the stored values come back for us to show.
      try {
        const location = await createPlacesApi(transport).updateVenueLocation(place.id, {
          countryCode: deviceCountry,
          timezone: device,
          onlyIfUnset: true,
        });
        setCountryCode(location.countryCode ?? "");
        setTimezone(location.timezone ?? "");
        setStored({ country: location.countryCode, zone: location.timezone });
        if (location.timezone === device && location.countryCode === deviceCountry) {
          setNotice(
            `Time zone set to ${device} from this device. Change it if the venue is elsewhere.`,
          );
          onSaved();
        }
      } catch {
        // Nothing was written; the owner can still set the venue time zone manually.
        setCorrecting(true);
      }
    })();
    // Reads only stable props; the guard above makes this run once per venue.
  }, [unconfigured, device, deviceCountry]);

  const canAutoDetect = unconfigured && Boolean(device && deviceCountry);
  const open = correcting || (!isSet && !canAutoDetect);

  return (
    <>
      <PitchVenueMapLocation place={place} onSaved={onSaved} />
      <section
        className="panel pitch-venue-location-editor"
        aria-labelledby="pitch-venue-location-title"
      >
        <p className="eyebrow">BOOKING LOCATION</p>
        <h3 id="pitch-venue-location-title">Venue country and time zone</h3>
        {isSet && !open ? (
          <p>
            Venue time zone: <strong>{stored.zone}</strong> ({stored.country}). Bookings and opening
            hours use it.{" "}
            <button type="button" onClick={() => setCorrecting(true)}>
              Change
            </button>
          </p>
        ) : (
          <p className="muted">
            The time zone is used for local opening hours and bookings. It comes from the venue, not
            from the device of whoever is viewing it.
          </p>
        )}
        {notice ? (
          <p className="status" role="status">
            {notice}
          </p>
        ) : null}
        {open ? (
          <>
            <div className="pitch-venue-location-editor__fields">
              <label>
                Country code
                <input
                  autoComplete="country"
                  maxLength={2}
                  value={countryCode}
                  onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
                  placeholder="TN"
                />
                <span className="muted">ISO 3166-1 alpha-2, for example TN</span>
              </label>
              <label>
                IANA time zone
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
                <span className="muted">For example Africa/Tunis or Europe/Paris</span>
              </label>
            </div>
            {device && device !== timezone.trim() ? (
              <p className="muted">
                This device is set to {device}. It is only a suggestion; the venue&apos;s own time
                zone is what bookings use.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setTimezone(device);
                    if (deviceCountry && !countryCode.trim()) setCountryCode(deviceCountry);
                  }}
                >
                  Use {device}
                </button>
              </p>
            ) : null}
            {zoneUnknown ? (
              <p className="error" role="alert">
                This is not a recognised IANA time zone.
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void persist(countryCode, timezone, "Venue time zone saved.")}
              disabled={saving || zoneUnknown}
            >
              {saving ? "Saving…" : "Save venue location"}
            </button>
            {isSet ? (
              <button type="button" disabled={saving} onClick={() => setCorrecting(false)}>
                Cancel
              </button>
            ) : null}
          </>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </>
  );
}
