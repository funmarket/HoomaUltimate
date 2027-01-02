import { useState } from "react";
import type { PitchResourceSummary } from "@hooma/contracts/pitch";
import { PitchOpeningHoursEditor } from "./PitchOpeningHoursEditor";
import { PitchResourcePricingEditor } from "./PitchResourcePricingEditor";
import { usePitchText } from "./use-pitch-text";

/** Pricing and Opening hours: choose the field, then edit it in place. */
export function PitchFieldSettings({
  view,
  placeId,
  readOnly,
  resources,
  loadError,
  onFieldsChanged,
  onHoursChanged,
}: {
  readonly view: "pricing" | "hours";
  readonly placeId: string;
  readonly readOnly: boolean;
  readonly resources: readonly PitchResourceSummary[] | null;
  readonly loadError: string;
  readonly onFieldsChanged: () => Promise<void>;
  readonly onHoursChanged: () => void;
}) {
  const { t } = usePitchText();
  const [chosen, setChosen] = useState("");
  const active = (resources ?? []).filter((resource) => !resource.archivedAt);
  const field = active.find((resource) => resource.id === chosen) ?? active[0];
  if (loadError)
    return (
      <p className="error" role="alert">
        {loadError}
      </p>
    );
  if (resources === null) return <p className="status">Loading fields…</p>;
  if (!field) return <p className="muted">No rentable fields have been added to this Pitch.</p>;
  return (
    <>
      <label className="pitch-label">
        {t("pitchFieldName")}
        <select value={field.id} onChange={(event) => setChosen(event.currentTarget.value)}>
          {active.map((resource) => (
            <option key={resource.id} value={resource.id}>
              {resource.name}
            </option>
          ))}
        </select>
      </label>
      {view === "pricing" ? (
        <PitchResourcePricingEditor
          key={field.id}
          placeId={placeId}
          resourceId={field.id}
          readOnly={readOnly}
          onSaved={onFieldsChanged}
        />
      ) : (
        <PitchOpeningHoursEditor
          key={field.id}
          placeId={placeId}
          resourceId={field.id}
          readOnly={readOnly}
          slotDurationMinutes={field.slotDurationMinutes}
          onSaved={onHoursChanged}
        />
      )}
    </>
  );
}
