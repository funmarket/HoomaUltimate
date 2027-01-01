import { useMemo, useState } from "react";
import type {
  PitchResourceCreateInput,
  PitchResourceEnvironment,
  PitchResourceSummary,
  PitchResourceSurfaceType,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { formatPitchHourlyRate } from "./pricing";
import {
  PITCH_ENVIRONMENT_OPTIONS,
  PITCH_FORMAT_OPTIONS,
  PITCH_SURFACE_OPTIONS,
  pitchEnvironmentLabel,
  pitchFormatLabel,
  pitchSurfaceLabel,
} from "./pitch-resource-labels";
import { PitchOpeningHoursEditor } from "./PitchOpeningHoursEditor";
import { PitchResourcePricingEditor } from "./PitchResourcePricingEditor";

/** Which management section this is: all field controls, or only the rate or hours entry. */
export type PitchResourceView = "fields" | "pricing" | "hours";

type Props = {
  readonly view?: PitchResourceView;
  readonly placeId: string;
  readonly readOnly: boolean;
  readonly venueTimeZoneReady: boolean;
  /** The shared field list owned by Manage Pitch; null until the venue's read completes. */
  readonly resources: readonly PitchResourceSummary[] | null;
  readonly loadError: string;
  /** Reload the shared field list and calendar after a field or rate change. */
  readonly onFieldsChanged: () => Promise<void>;
  /** Called after weekly hours save so setup guidance and the calendar re-read. */
  readonly onHoursChanged: () => void;
};

const VIEW_TITLE: Record<PitchResourceView, string> = {
  fields: "Rentable fields",
  pricing: "Pricing",
  hours: "Opening hours",
};
const VIEW_HINT: Record<PitchResourceView, string> = {
  fields:
    "Each field has its own format, surface and rental duration. Existing fields are not created automatically.",
  pricing: "Choose a field to set its hourly rate and peak pricing.",
  hours: "Choose a field to set its weekly opening hours.",
};

const EMPTY_FORM: PitchResourceCreateInput = {
  name: "",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
};

export function PitchResourceManager({
  view = "fields",
  placeId,
  readOnly,
  venueTimeZoneReady,
  resources: sharedResources,
  loadError,
  onFieldsChanged,
  onHoursChanged,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const resources = sharedResources ?? [];
  const [form, setForm] = useState<PitchResourceCreateInput>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const loading = sharedResources === null && !loadError;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pricingResourceId, setPricingResourceId] = useState<string | null>(null);
  const [hoursResourceId, setHoursResourceId] = useState<string | null>(null);

  function startEditing(resource: PitchResourceSummary) {
    setEditingId(resource.id);
    setArchivingId(null);
    setForm({
      name: resource.name,
      format: resource.format,
      surfaceType: resource.surfaceType,
      environment: resource.environment,
      floodlit: resource.floodlit,
      slotDurationMinutes: resource.slotDurationMinutes,
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    setSaving(true);
    setError("");
    try {
      if (editingId) await api.updateResource(placeId, editingId, form);
      else await api.createResource(placeId, form);
      resetForm();
      await onFieldsChanged();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Pitch field"));
    } finally {
      setSaving(false);
    }
  }

  async function archive(resourceId: string) {
    setSaving(true);
    setError("");
    try {
      await api.archiveResource(placeId, resourceId);
      setArchivingId(null);
      if (editingId === resourceId) resetForm();
      await onFieldsChanged();
    } catch (reason) {
      setError(protectedError(reason, "Unable to archive Pitch field"));
    } finally {
      setSaving(false);
    }
  }

  async function manageRates(resource: PitchResourceSummary) {
    if (pricingResourceId === resource.id) {
      setPricingResourceId(null);
      return;
    }
    setPricingResourceId(resource.id);
  }

  return (
    <section className="panel pitch-resource-manager" aria-labelledby="pitch-resources-title">
      <h3 id="pitch-resources-title">{VIEW_TITLE[view]}</h3>
      <p className="muted">{VIEW_HINT[view]}</p>
      {!venueTimeZoneReady ? (
        <p className="status">
          Venue location details are still being set up automatically. Online availability starts
          once they are.
        </p>
      ) : null}
      {error || loadError ? (
        <p className="error" role="alert">
          {error || loadError}
        </p>
      ) : null}
      {loading ? <p className="status">Loading fields…</p> : null}
      {sharedResources !== null && resources.length === 0 ? (
        <p className="muted">No rentable fields have been added to this Pitch.</p>
      ) : null}
      <div className="pitch-resource-list">
        {resources.map((resource) => (
          <article className="pitch-resource-card" key={resource.id}>
            <div className="pitch-resource-card__facts">
              <h4>{resource.name}</h4>
              <p>
                {pitchFormatLabel(resource.format)} · {pitchSurfaceLabel(resource.surfaceType)} ·{" "}
                {pitchEnvironmentLabel(resource.environment)}
              </p>
              <p>
                {resource.slotDurationMinutes} minute slots ·{" "}
                {resource.floodlit ? "Floodlit" : "Not floodlit"}
              </p>
              <p>
                {resource.baseRateMinor !== null && resource.currency
                  ? `${formatPitchHourlyRate(resource.baseRateMinor, resource.currency)} ${resource.currency} / hour`
                  : "Pricing not configured"}
              </p>
              {resource.archivedAt ? <p className="muted">Archived</p> : null}
            </div>
            {!resource.archivedAt ? (
              <div className="pitch-resource-card__actions">
                {archivingId === resource.id ? (
                  <div
                    className="pitch-resource-archive-confirm"
                    role="group"
                    aria-label={`Archive ${resource.name}`}
                  >
                    <span>Archive this field? Its rental history will remain.</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void archive(resource.id)}
                    >
                      Confirm archive
                    </button>
                    <button type="button" disabled={saving} onClick={() => setArchivingId(null)}>
                      Keep field
                    </button>
                  </div>
                ) : (
                  <>
                    {view === "fields" && !readOnly ? (
                      <button type="button" onClick={() => startEditing(resource)}>
                        Edit field
                      </button>
                    ) : null}
                    {view !== "hours" ? (
                      <button type="button" onClick={() => void manageRates(resource)}>
                        {pricingResourceId === resource.id
                          ? "Close rates"
                          : readOnly
                            ? "View rates"
                            : "Manage rates"}
                      </button>
                    ) : null}
                    {view !== "pricing" ? (
                      <button
                        type="button"
                        onClick={() =>
                          setHoursResourceId(hoursResourceId === resource.id ? null : resource.id)
                        }
                      >
                        {hoursResourceId === resource.id
                          ? "Close hours"
                          : readOnly
                            ? "View hours"
                            : "Manage hours"}
                      </button>
                    ) : null}
                    {view === "fields" && !readOnly ? (
                      <button type="button" onClick={() => setArchivingId(resource.id)}>
                        Archive
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
            {hoursResourceId === resource.id ? (
              <PitchOpeningHoursEditor
                placeId={placeId}
                resourceId={resource.id}
                readOnly={readOnly}
                slotDurationMinutes={resource.slotDurationMinutes}
                onSaved={onHoursChanged}
              />
            ) : null}
            {pricingResourceId === resource.id ? (
              <PitchResourcePricingEditor
                placeId={placeId}
                resourceId={resource.id}
                readOnly={readOnly}
                onSaved={onFieldsChanged}
              />
            ) : null}
          </article>
        ))}
      </div>
      {view === "fields" && !readOnly ? (
        <form className="pitch-resource-form" onSubmit={(event) => void save(event)}>
          <h4>{editingId ? "Edit field" : "Add a rentable field"}</h4>
          <label>
            Field name
            <input
              required
              maxLength={120}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </label>
          <div className="pitch-resource-form__grid">
            <label>
              Football format
              <select
                value={form.format}
                onChange={(event) =>
                  setForm({ ...form, format: event.target.value as typeof form.format })
                }
              >
                {PITCH_FORMAT_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Surface
              <select
                value={form.surfaceType}
                onChange={(event) =>
                  setForm({ ...form, surfaceType: event.target.value as PitchResourceSurfaceType })
                }
              >
                {PITCH_SURFACE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Environment
              <select
                value={form.environment}
                onChange={(event) =>
                  setForm({ ...form, environment: event.target.value as PitchResourceEnvironment })
                }
              >
                {PITCH_ENVIRONMENT_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Slot duration (minutes)
              <input
                required
                type="number"
                min={1}
                max={1440}
                step={1}
                value={form.slotDurationMinutes}
                onChange={(event) =>
                  setForm({ ...form, slotDurationMinutes: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <label className="pitch-resource-form__checkbox">
            <input
              type="checkbox"
              checked={form.floodlit}
              onChange={(event) => setForm({ ...form, floodlit: event.target.checked })}
            />
            Floodlit field
          </label>
          <div className="pitch-resource-form__actions">
            <button type="submit" disabled={saving}>
              {saving ? "Saving…" : editingId ? "Save field" : "Add field"}
            </button>
            {editingId ? (
              <button type="button" disabled={saving} onClick={resetForm}>
                Cancel edit
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}
