import { useState } from "react";
import { placeVenueLocationPairSchema } from "@hooma/contracts/places";

type Zone = { readonly countryCode: string; readonly timezone: string };

type Props = {
  /** The zone detected from this device, or null when none can be reliably proposed. */
  readonly detected: Zone | null;
  /** Reports the value that will be sent with the registration, or null to leave it unset. */
  readonly onChange: (value: Zone | null) => void;
};

/**
 * Shows the device-detected venue time zone before an owner submits a new Pitch, so it is never
 * assigned silently. It is a suggestion: the owner can change it or leave it unset.
 */
export function PitchRegistrationTimeZone({ detected, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  const [country, setCountry] = useState(detected?.countryCode ?? "");
  const [zone, setZone] = useState(detected?.timezone ?? "");
  const [current, setCurrent] = useState<Zone | null>(detected);
  const blank = !country.trim() && !zone.trim();
  const invalid =
    editing &&
    !blank &&
    !placeVenueLocationPairSchema.safeParse({
      countryCode: country.trim().toUpperCase(),
      timezone: zone.trim(),
    }).success;

  function apply(nextCountry: string, nextZone: string) {
    const parsed = placeVenueLocationPairSchema.safeParse({
      countryCode: nextCountry.trim().toUpperCase(),
      timezone: nextZone.trim(),
    });
    const next = parsed.success ? parsed.data : null;
    setCurrent(next);
    onChange(next);
  }

  if (!detected && !editing) {
    return (
      <p className="muted">
        The venue time zone can be set after approval from Manage Pitch.{" "}
        <button type="button" onClick={() => setEditing(true)}>
          Set it now
        </button>
      </p>
    );
  }
  return (
    <section className="hooma-form__section" aria-label="Venue time zone">
      <p>
        {current ? (
          <>
            Venue time zone: <strong>{current.timezone}</strong> ({current.countryCode}), detected
            from this device. Bookings and opening hours use it. Change it if the venue is in
            another place.
          </>
        ) : (
          "No venue time zone will be saved with this registration."
        )}{" "}
        {!editing ? (
          <button type="button" onClick={() => setEditing(true)}>
            Change
          </button>
        ) : null}
      </p>
      {editing ? (
        <div>
          <label className="hooma-field">
            <span>Country code</span>
            <input
              maxLength={2}
              value={country}
              placeholder="TN"
              onChange={(event) => {
                setCountry(event.target.value.toUpperCase());
                apply(event.target.value, zone);
              }}
            />
          </label>
          <label className="hooma-field">
            <span>IANA time zone</span>
            <input
              value={zone}
              placeholder="Africa/Tunis"
              onChange={(event) => {
                setZone(event.target.value);
                apply(country, event.target.value);
              }}
            />
          </label>
          {invalid ? (
            <p className="error" role="alert">
              Enter a valid country and time zone, or clear both to set it later.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
