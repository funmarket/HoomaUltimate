import { useMemo, useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { PitchVenueMapLocation } from "./PitchVenueMapLocation";
import { deviceTimeZone, supportedTimeZones } from "./pitch-timezones";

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
  const [saved, setSaved] = useState(false);
  const zones = useMemo(supportedTimeZones, []);
  const device = useMemo(() => {
    const zone = deviceTimeZone();
    // UTC is a placeholder for an unconfigured device, never a venue's own time zone.
    return zone && !/^(Etc\/)?(UTC|GMT)$/i.test(zone) ? zone : null;
  }, []);
  const zoneUnknown =
    zones.length > 0 && timezone.trim() !== "" && !zones.includes(timezone.trim());

  async function save() {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const api = createPlacesApi(transport);
      const location = await api.updateVenueLocation(place.id, {
        countryCode: countryCode.trim() ? countryCode.trim().toUpperCase() : null,
        timezone: timezone.trim() || null,
      });
      setCountryCode(location.countryCode ?? "");
      setTimezone(location.timezone ?? "");
      setSaved(true);
      onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save venue location"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PitchVenueMapLocation place={place} onSaved={onSaved} />
      <section
        className="panel pitch-venue-location-editor"
        aria-labelledby="pitch-venue-location-title"
      >
        <p className="eyebrow">BOOKING LOCATION</p>
        <h3 id="pitch-venue-location-title">Venue country and time zone</h3>
        <p className="muted">
          Confirm the country and time zone of the venue you located above. The time zone is used
          for local opening hours and bookings.
        </p>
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
            This device is set to {device}. It is only a suggestion; the venue's own time zone is
            what bookings use.{" "}
            <button type="button" onClick={() => setTimezone(device)}>
              Use {device}
            </button>
          </p>
        ) : null}
        {zoneUnknown ? (
          <p className="error" role="alert">
            This is not a recognised IANA time zone.
          </p>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? (
          <p className="status" role="status">
            Venue time zone saved.
          </p>
        ) : null}
        <button type="button" onClick={() => void save()} disabled={saving || zoneUnknown}>
          {saving ? "Saving…" : "Save venue location"}
        </button>
      </section>
    </>
  );
}
