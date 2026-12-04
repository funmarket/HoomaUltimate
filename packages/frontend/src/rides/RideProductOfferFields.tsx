import { useRef } from "react";
import type { RideProductDraft } from "./ride-product-draft";

const vehicleFields = [
  ["vehicleMake", "Vehicle make"],
  ["vehicleModel", "Vehicle model"],
  ["vehicleColor", "Vehicle color"],
] as const;
const maximumWaypoints = 20;

export function RideProductOfferFields({
  draft,
  update,
  photo,
  onPhotoChange,
}: {
  readonly draft: RideProductDraft;
  readonly update: (
    patch: Partial<
      Pick<RideProductDraft, "vehicleMake" | "vehicleModel" | "vehicleColor" | "waypoints">
    >,
  ) => void;
  readonly photo: File | null;
  readonly onPhotoChange: ((file: File | null) => void) | undefined;
}) {
  const fileInput = useRef<HTMLInputElement>(null);

  function updateWaypoints(waypoints: RideProductDraft["waypoints"]) {
    update({ waypoints });
  }

  return (
    <>
      <section className="ride-form-section">
        <h2 className="eyebrow">Vehicle</h2>
        <div className="ride-form__grid">
          {vehicleFields.map(([key, label]) => (
            <label className="ride-field" key={key}>
              <span>{label}</span>
              <input
                value={draft[key]}
                maxLength={80}
                onChange={(event) => update({ [key]: event.target.value })}
              />
            </label>
          ))}
        </div>
        {onPhotoChange ? (
          <>
            <label className="ride-field">
              <span>Optional vehicle photo</span>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(event) => onPhotoChange(event.target.files?.[0] ?? null)}
              />
            </label>
            {photo ? (
              <>
                <p className="ride-product-file-name">{photo.name} selected</p>
                <button
                  type="button"
                  className="ride-button"
                  onClick={() => {
                    if (fileInput.current) fileInput.current.value = "";
                    onPhotoChange(null);
                  }}
                >
                  Remove selected photo
                </button>
              </>
            ) : null}
          </>
        ) : null}
      </section>
      <section className="ride-form-section">
        <h2 className="eyebrow">Waypoints</h2>
        <small>Optional public area names, in trip order. Do not enter private addresses.</small>
        {draft.waypoints.map((waypoint, index) => (
          <div className="ride-product-waypoint" key={waypoint.sequence}>
            <label className="ride-field">
              <span>{`Waypoint ${index + 1} area`}</span>
              <input
                value={waypoint.areaLabel}
                maxLength={160}
                required
                onChange={(event) =>
                  updateWaypoints(
                    draft.waypoints.map((entry, position) =>
                      position === index ? { ...entry, areaLabel: event.target.value } : entry,
                    ),
                  )
                }
              />
            </label>
            <button
              className="ride-button"
              type="button"
              onClick={() =>
                updateWaypoints(draft.waypoints.filter((_, position) => position !== index))
              }
            >
              {`Remove waypoint ${index + 1}`}
            </button>
          </div>
        ))}
        <button
          className="ride-button"
          type="button"
          disabled={draft.waypoints.length >= maximumWaypoints}
          onClick={() => {
            // Preserve all loaded entries until a waypoint is actually added or changed.
            const last = Math.max(-1, ...draft.waypoints.map((waypoint) => waypoint.sequence));
            const existing =
              last < 100
                ? draft.waypoints
                : draft.waypoints.map((waypoint, sequence) => ({ ...waypoint, sequence }));
            updateWaypoints([
              ...existing,
              { areaLabel: "", sequence: last < 100 ? last + 1 : existing.length },
            ]);
          }}
        >
          Add waypoint
        </button>
      </section>
    </>
  );
}
