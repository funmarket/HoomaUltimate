import { useEffect, useState } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { PitchApi } from "./api";
import { formatPitchHourlyRate } from "./pricing";
import { formatPitchFieldFormat } from "./PitchResourceFieldForm";
import type { PitchManagedResources } from "./usePitchManagedResources";

export type PitchResourceEditorTarget =
  | { readonly editor: "create" }
  | { readonly resourceId: string; readonly editor: "field" | "schedule" | "pricing" };

export type PitchSetupEditorTarget = PitchResourceEditorTarget | { readonly editor: "venue" };

type Props = {
  readonly api: PitchApi;
  readonly placeId: string;
  readonly locationReady: boolean;
  readonly locationLabel?: string | null;
  readonly revision: number;
  readonly managedResources: PitchManagedResources;
  readonly editorOpen?: boolean;
  readonly onOpenEditor: (target: PitchSetupEditorTarget) => void;
};

export function PitchBookingSetup({
  api,
  placeId,
  locationReady,
  locationLabel,
  revision,
  managedResources,
  editorOpen = false,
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
  const refreshing = result?.revision !== revision || managedResources.status === "loading";
  const fields = result?.pitch?.resources ?? [];
  const field =
    fields.find(
      (candidate) =>
        selection?.placeId === placeId && candidate.resourceId === selection.resourceId,
    ) ?? fields[0];
  const details =
    managedResources.status === "ready"
      ? managedResources.items.find((item) => item.id === field?.resourceId)
      : undefined;
  const inventoryKnown = result?.pitch?.resources !== undefined;
  const fullSlot = Boolean(field?.hasOpeningHours && field.hasCompleteSlot !== false);
  const configurationKnown = !refreshing && inventoryKnown && managedResources.status === "ready";
  const fieldReady = Boolean(configurationKnown && locationReady && fullSlot && field?.hasPrice);
  const uncheckedLabel = refreshing ? "Checking saved setup…" : "Not checked";
  const setupStatus = refreshing
    ? "Checking field setup…"
    : !configurationKnown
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
      <h3 id="pitch-booking-setup-title" tabIndex={-1}>
        Set up your bookings
      </h3>
      <p>Complete the field configuration to start receiving reservations.</p>
      {field && fields.length > 1 ? (
        <label className="hooma-field">
          <span>Selected field</span>
          <select
            value={field.resourceId}
            disabled={editorOpen || !configurationKnown}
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
          <button
            type="button"
            className="pitch-setup-row__action"
            disabled={editorOpen}
            aria-label={locationReady ? "Edit venue location" : "Set up venue location"}
            onClick={() => onOpenEditor({ editor: "venue" })}
          >
            {locationReady ? "Edit" : "Set up"}
          </button>
        </li>
        <li data-ready={configurationKnown && Boolean(field)}>
          <div className="pitch-setup-row__copy">
            <strong>Your field</strong>
            <span>
              {!configurationKnown
                ? uncheckedLabel
                : field
                  ? `${field.name}${details ? ` · ${formatPitchFieldFormat(details.format)} · ${details.slotDurationMinutes} minutes` : ""}`
                  : "Add a field"}
            </span>
          </div>
          <button
            type="button"
            className="pitch-setup-row__action"
            disabled={editorOpen || !configurationKnown}
            aria-label={field ? `Edit field ${field.name}` : "Add field"}
            onClick={() =>
              onOpenEditor(
                field ? { resourceId: field.resourceId, editor: "field" } : { editor: "create" },
              )
            }
          >
            {field ? "Edit" : "Set up"}
          </button>
        </li>
        <li data-ready={configurationKnown && fullSlot}>
          <div className="pitch-setup-row__copy">
            <strong>Opening hours</strong>
            <span>
              {!configurationKnown
                ? uncheckedLabel
                : field
                  ? fullSlot
                    ? "Weekly hours configured"
                    : field.hasOpeningHours
                      ? "No period fits a full slot"
                      : "Add your weekly opening times"
                  : "Add a field first"}
            </span>
          </div>
          <button
            type="button"
            className="pitch-setup-row__action"
            disabled={editorOpen || !configurationKnown || !field || !locationReady}
            aria-label={`${field?.hasOpeningHours ? "Edit" : "Set up"} opening hours${field ? ` for ${field.name}` : ""}`}
            onClick={() =>
              field && onOpenEditor({ resourceId: field.resourceId, editor: "schedule" })
            }
          >
            {field?.hasOpeningHours ? "Edit" : "Set up"}
          </button>
        </li>
        <li data-ready={configurationKnown && Boolean(field?.hasPrice)}>
          <div className="pitch-setup-row__copy">
            <strong>Pricing</strong>
            <span>
              {!configurationKnown
                ? uncheckedLabel
                : field?.hasPrice
                  ? details && details.baseRateMinor !== null && details.currency
                    ? `${formatPitchHourlyRate(details.baseRateMinor, details.currency)} ${details.currency} / hour`
                    : "Rental rate configured"
                  : "Set your rental rate"}
            </span>
          </div>
          <button
            type="button"
            className="pitch-setup-row__action"
            disabled={editorOpen || !configurationKnown || !field}
            aria-label={`${field?.hasPrice ? "Edit" : "Set up"} pricing${field ? ` for ${field.name}` : ""}`}
            onClick={() =>
              field && onOpenEditor({ resourceId: field.resourceId, editor: "pricing" })
            }
          >
            {field?.hasPrice ? "Edit" : "Set up"}
          </button>
        </li>
      </ol>
    </section>
  );
}
