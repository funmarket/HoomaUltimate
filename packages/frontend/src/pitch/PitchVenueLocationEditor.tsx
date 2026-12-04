import { useState } from "react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";

type Props = {
  readonly place: PublicPlaceSummary;
  readonly onSaved: () => void;
  readonly onSavingChange?: (saving: boolean) => void;
};

export function PitchVenueLocationEditor({ place, onSaved, onSavingChange }: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const [countryCode, setCountryCode] = useState(place.countryCode ?? "");
  const [timezone, setTimezone] = useState(place.timezone ?? "");
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function save() {
    const country = countryCode.trim().toUpperCase();
    const zone = timezone.trim();
    if (saving || !/^[A-Z]{2}$/.test(country) || !zone) return;
    setSaving(true);
    onSavingChange?.(true);
    setError("");
    setSaved(false);
    try {
      const api = createPlacesApi(transport);
      const location = await api.updateVenueLocation(place.id, {
        countryCode: country,
        timezone: zone,
      });
      setCountryCode(location.countryCode ?? "");
      setTimezone(location.timezone ?? "");
      setSaved(true);
      onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save venue location"));
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  return (
    <section
      className="panel pitch-venue-location-editor hooma-canvas-fields"
      aria-labelledby="pitch-venue-location-title"
    >
      <p className="eyebrow">BOOKING LOCATION</p>
      <h3 id="pitch-venue-location-title">Venue country and time zone</h3>
      <p className="muted">
        Set the real venue location before schedules and availability are configured. Time zone is
        used for local opening hours and bookings. Confirm both match the venue before saving.
      </p>
      <div className="pitch-venue-location-editor__fields">
        <label>
          Country code (letters, not phone prefix)
          <input
            disabled={saving}
            autoComplete="country"
            maxLength={2}
            value={countryCode}
            onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
            placeholder="TN"
          />
          <span className="muted">ISO 3166-1 alpha-2, for example TN</span>
        </label>
        <label>
          Time zone
          <input
            disabled={saving}
            autoComplete="off"
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            placeholder="Enter the venue time zone"
          />
          <span className="muted">
            Use the device suggestion if it matches where this venue operates.
          </span>
        </label>
      </div>
      {deviceTimeZone && timezone !== deviceTimeZone ? (
        <button
          className="hooma-outline-control"
          type="button"
          disabled={saving}
          onClick={() => setTimezone(deviceTimeZone)}
        >
          Use device time · {deviceTimeZone}
        </button>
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
      <button
        className="hooma-outline-control hooma-outline-control--primary"
        type="button"
        onClick={() => void save()}
        disabled={saving || !/^[A-Z]{2}$/.test(countryCode.trim()) || !timezone.trim()}
      >
        {saving ? "Saving…" : "Save venue location"}
      </button>
    </section>
  );
}
