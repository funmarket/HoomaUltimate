import { placeVenueLocationPairSchema } from "@hooma/contracts/places";

export type RegistrationZone = { readonly countryCode: string; readonly timezone: string };

/** The single authoritative registration zone state, owned by the Add Pitch page. */
export type RegistrationZoneDraft = {
  readonly country: string;
  readonly zone: string;
  /** "detected" until the owner edits it; "manual" once they have. */
  readonly source: "detected" | "manual";
  readonly editing: boolean;
};

export function initialZoneDraft(detected: RegistrationZone | null): RegistrationZoneDraft {
  return {
    country: detected?.countryCode ?? "",
    zone: detected?.timezone ?? "",
    source: "detected",
    editing: false,
  };
}

/**
 * What the registration will send, derived only from the draft: the pair when valid, null when
 * both fields are blank, and "invalid" when something is typed that is not a valid pair.
 */
export function resolveRegistrationZone(
  draft: RegistrationZoneDraft,
): RegistrationZone | null | "invalid" {
  if (!draft.country.trim() && !draft.zone.trim()) return null;
  const parsed = placeVenueLocationPairSchema.safeParse({
    countryCode: draft.country.trim().toUpperCase(),
    timezone: draft.zone.trim(),
  });
  return parsed.success ? parsed.data : "invalid";
}

type Props = {
  readonly detected: RegistrationZone | null;
  readonly draft: RegistrationZoneDraft;
  readonly onChange: (draft: RegistrationZoneDraft) => void;
};

/**
 * Shows the venue time zone an owner registration will carry, before it is submitted. It is
 * controlled: the draft lives in the page, so the text shown and the payload sent cannot differ.
 */
export function PitchRegistrationTimeZone({ detected, draft, onChange }: Props) {
  const resolved = resolveRegistrationZone(draft);
  const origin = draft.source === "detected" ? "detected from this device" : "set by you";
  return (
    <section className="hooma-form__section" aria-label="Venue time zone">
      <p>
        {resolved && resolved !== "invalid" ? (
          <>
            Venue time zone: <strong>{resolved.timezone}</strong> ({resolved.countryCode}), {origin}
            . Bookings and opening hours use it. Change it if the venue is in another place.
          </>
        ) : resolved === "invalid" ? (
          "This venue time zone is not valid yet, so the Pitch cannot be submitted."
        ) : (
          "No venue time zone will be saved with this registration. You can set it after approval from Manage Pitch."
        )}{" "}
        {!draft.editing ? (
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => onChange({ ...draft, editing: true })}
          >
            {resolved || draft.source === "manual" ? "Change" : "Set it now"}
          </button>
        ) : null}
      </p>
      {draft.editing ? (
        <div>
          <label className="hooma-field">
            <span>Country code</span>
            <input
              maxLength={2}
              value={draft.country}
              placeholder="TN"
              onChange={(event) =>
                onChange({ ...draft, country: event.target.value.toUpperCase(), source: "manual" })
              }
            />
          </label>
          <label className="hooma-field">
            <span>IANA time zone</span>
            <input
              value={draft.zone}
              placeholder="Africa/Tunis"
              onChange={(event) =>
                onChange({ ...draft, zone: event.target.value, source: "manual" })
              }
            />
          </label>
          {resolved === "invalid" ? (
            <p className="error" role="alert">
              Enter a valid country code and IANA time zone, or clear both to set it later.
            </p>
          ) : null}
          {detected && draft.source === "manual" ? (
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              onClick={() => onChange(initialZoneDraft(detected))}
            >
              Use {detected.timezone} detected from this device
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
