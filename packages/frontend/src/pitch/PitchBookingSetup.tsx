import { useEffect, useState } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api";

export type PitchSetupEditorTarget = {
  readonly resourceId: string;
  readonly editor: "field" | "schedule" | "pricing";
};

type Props = {
  readonly api: PitchApi;
  readonly placeId: string;
  readonly locationReady: boolean;
  readonly locationLabel?: string | null;
  readonly revision: number;
  readonly onOpenEditor: (target: PitchSetupEditorTarget) => void;
};

export function PitchBookingSetup({
  api,
  placeId,
  locationReady,
  locationLabel,
  revision,
  onOpenEditor,
}: Props) {
  const [read, setRead] = useState<{
    readonly placeId: string;
    readonly revision: number;
    readonly pitch: PublicPitch | null;
  } | null>(null);
  const [selection, setSelection] = useState<{ placeId: string; resourceId: string } | null>(null);
  useEffect(() => {
    let current = true;
    void api.get(placeId).then(
      (pitch) => {
        if (current) setRead({ placeId, revision, pitch });
      },
      () => {
        if (current) setRead({ placeId, revision, pitch: null });
      },
    );
    return () => {
      current = false;
    };
  }, [api, placeId, revision]);

  const result = read?.placeId === placeId ? read : null;
  const refreshing = result?.revision !== revision;
  const fields = result?.pitch?.resources ?? [];
  const field =
    fields.find(
      (candidate) =>
        selection?.placeId === placeId && candidate.resourceId === selection.resourceId,
    ) ?? fields[0];
  const inventoryKnown = result?.pitch?.resources !== undefined;
  const fullSlot = Boolean(field?.hasOpeningHours && field.hasCompleteSlot !== false);
  const fieldReady = Boolean(locationReady && fullSlot && field?.hasPrice);
  const setupStatus = refreshing
    ? "Checking field setup…"
    : !inventoryKnown
      ? "Could not check field setup."
      : field
        ? `${field.name}: ${fieldReady ? "ready to accept bookings" : "setup incomplete"}`
        : `${locationReady ? 1 : 0} of 4 steps ready`;
  return (
    <section
      className="panel pitch-owner-state pitch-booking-setup"
      aria-labelledby="pitch-booking-setup-title"
    >
      <p className="pitch-detail-hero__eyebrow">PITCH · BUSINESS MANAGEMENT</p>
      <h3 id="pitch-booking-setup-title">Set up your bookings</h3>
      <p>Complete the field configuration to start receiving reservations.</p>
      {field ? (
        <label className="hooma-field">
          <span>Selected field</span>
          <select
            value={field.resourceId}
            onChange={(event) => setSelection({ placeId, resourceId: event.currentTarget.value })}
          >
            {fields.map((option) => (
              <option key={option.resourceId} value={option.resourceId}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p className="muted" role="status">
        {setupStatus}
      </p>
      <ol>
        <li data-ready={locationReady}>
          <div className="pitch-setup-row__copy">
            <strong>Venue location</strong>
            <span>
              {locationReady ? (locationLabel ?? "Saved") : "Set your country and time zone"}
            </span>
          </div>
          <a href="#pitch-venue-location-title" className="hooma-outline-control">
            {locationReady ? "Edit" : "Set up"}
          </a>
        </li>
        <li data-ready={Boolean(field)}>
          <div className="pitch-setup-row__copy">
            <strong>Your field</strong>
            <span>
              {field
                ? `${field.name}${field.slotDurationMinutes ? ` · ${field.slotDurationMinutes} minutes` : ""}`
                : inventoryKnown
                  ? "Add a field"
                  : "Not checked"}
            </span>
          </div>
          {field ? (
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              aria-label={`Edit field ${field.name}`}
              onClick={() => onOpenEditor({ resourceId: field.resourceId, editor: "field" })}
            >
              Edit
            </button>
          ) : (
            <a href="#pitch-rentable-fields" className="hooma-outline-control">
              Set up
            </a>
          )}
        </li>
        <li data-ready={fullSlot}>
          <div className="pitch-setup-row__copy">
            <strong>Opening hours</strong>
            <span>
              {field
                ? fullSlot
                  ? "Saved"
                  : field.hasOpeningHours
                    ? "No period fits a full slot"
                    : "Add your weekly opening times"
                : "Add a field first"}
            </span>
          </div>
          {field && locationReady ? (
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              aria-label={`${field.hasOpeningHours ? "Edit" : "Set up"} opening hours for ${field.name}`}
              onClick={() => onOpenEditor({ resourceId: field.resourceId, editor: "schedule" })}
            >
              {field.hasOpeningHours ? "Edit" : "Set up"}
            </button>
          ) : field ? (
            <span className="muted">Set venue location first</span>
          ) : null}
        </li>
        <li data-ready={Boolean(field?.hasPrice)}>
          <div className="pitch-setup-row__copy">
            <strong>Pricing</strong>
            <span>{field?.hasPrice ? "Saved" : "Set your rental rate"}</span>
          </div>
          {field ? (
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              aria-label={`${field.hasPrice ? "Edit" : "Set up"} pricing for ${field.name}`}
              onClick={() => onOpenEditor({ resourceId: field.resourceId, editor: "pricing" })}
            >
              {field.hasPrice ? "Edit" : "Set up"}
            </button>
          ) : null}
        </li>
      </ol>
    </section>
  );
}
