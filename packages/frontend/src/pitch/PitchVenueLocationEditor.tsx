import { useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";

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
    <section
      className="panel pitch-venue-location-editor"
      aria-labelledby="pitch-venue-location-title"
    >
      <p className="eyebrow">BOOKING LOCATION</p>
      <h3 id="pitch-venue-location-title">Venue country and time zone</h3>
      <p className="muted">
        Set the real venue location before schedules and availability are configured. Time zone is
        used for local opening hours and bookings.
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
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            placeholder="Africa/Tunis"
          />
          <span className="muted">For example Africa/Tunis or Europe/Paris</span>
        </label>
      </div>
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
      <button type="button" onClick={() => void save()} disabled={saving}>
        {saving ? "Saving…" : "Save venue location"}
      </button>
    </section>
  );
}
