import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  PitchResourceCreateInput,
  PitchResourceEnvironment,
  PitchResourceSummary,
  PitchResourceSurfaceType,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { formatPitchHourlyRate } from "./pricing";
import { PitchOpeningHoursEditor } from "./PitchOpeningHoursEditor";
import { PitchResourcePricingEditor } from "./PitchResourcePricingEditor";

type Props = {
  readonly placeId: string;
  readonly readOnly: boolean;
  readonly venueTimeZoneReady: boolean;
  /** Reports every successful field-list read so setup guidance reuses it instead of refetching. */
  /** Called after weekly hours save so setup guidance re-reads cached schedules. */
  readonly onScheduleSaved?: () => void;
  /** Called after any successful field, rate or hours change so owner operations views re-read. */
  readonly onOperationsChanged?: () => void;
  readonly onResourcesLoaded?: (
    placeId: string,
    resources: readonly PitchResourceSummary[],
  ) => void;
};

const EMPTY_FORM: PitchResourceCreateInput = {
  name: "",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
};

const FORMATS = [
  ["FIVE_V_FIVE", "5 a side"],
  ["SIX_V_SIX", "6 a side"],
  ["SEVEN_V_SEVEN", "7 a side"],
  ["EIGHT_V_EIGHT", "8 a side"],
  ["NINE_V_NINE", "9 a side"],
  ["TEN_V_TEN", "10 a side"],
  ["ELEVEN_V_ELEVEN", "11 a side"],
] as const;

const SURFACES: readonly [PitchResourceSurfaceType, string][] = [
  ["ARTIFICIAL_TURF", "Artificial turf"],
  ["NATURAL_GRASS", "Natural grass"],
  ["HARD_SURFACE", "Hard surface"],
  ["OTHER", "Other"],
];

const ENVIRONMENTS: readonly [PitchResourceEnvironment, string][] = [
  ["OUTDOOR", "Outdoor"],
  ["INDOOR", "Indoor"],
  ["COVERED", "Covered"],
];
function formatLabel(value: string): string {
  return FORMATS.find(([format]) => format === value)?.[1] ?? value;
}

function optionLabel<T extends string>(options: readonly (readonly [T, string])[], value: T) {
  return options.find(([key]) => key === value)?.[1] ?? value;
}

export function PitchResourceManager({
  placeId,
  readOnly,
  venueTimeZoneReady,
  onResourcesLoaded,
  onScheduleSaved,
  onOperationsChanged,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [resources, setResources] = useState<readonly PitchResourceSummary[]>([]);
  const [form, setForm] = useState<PitchResourceCreateInput>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pricingResourceId, setPricingResourceId] = useState<string | null>(null);
  const [hoursResourceId, setHoursResourceId] = useState<string | null>(null);

  const latestRead = useRef(0);
  const loadResources = useCallback(async () => {
    const read = ++latestRead.current;
    setError("");
    try {
      const loaded = await api.listResources(placeId);
      // A newer read (or another venue) supersedes this response.
      if (read !== latestRead.current) return;
      setResources(loaded);
      onResourcesLoaded?.(placeId, loaded);
    } catch (reason) {
      if (read !== latestRead.current) return;
      setError(protectedError(reason, "Unable to load Pitch fields"));
    } finally {
      setLoading(false);
    }
  }, [api, placeId, protectedError, onResourcesLoaded]);

  useEffect(() => {
    setLoading(true);
    void loadResources();
  }, [loadResources]);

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
      await loadResources();
      onOperationsChanged?.();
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
      await loadResources();
      onOperationsChanged?.();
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
      <p className="eyebrow">RENTABLE FIELDS</p>
      <h3 id="pitch-resources-title">Pitch resources</h3>
      <p className="muted">
        Each field has its own format, surface and rental duration. Existing fields are not created
        automatically.
      </p>
      {!venueTimeZoneReady ? (
        <p className="status">
          Venue location details are still being set up automatically. Online availability starts
          once they are.
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p className="status">Loading fields…</p> : null}
      {!loading && resources.length === 0 ? (
        <p className="muted">No rentable fields have been added to this Pitch.</p>
      ) : null}
      <div className="pitch-resource-list">
        {resources.map((resource) => (
          <article className="pitch-resource-card" key={resource.id}>
            <div className="pitch-resource-card__facts">
              <h4>{resource.name}</h4>
              <p>
                {formatLabel(resource.format)} · {optionLabel(SURFACES, resource.surfaceType)} ·{" "}
                {optionLabel(ENVIRONMENTS, resource.environment)}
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
                ) : readOnly ? (
                  <>
                    <button type="button" onClick={() => void manageRates(resource)}>
                      {pricingResourceId === resource.id ? "Close rates" : "View rates"}
                    </button>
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
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => startEditing(resource)}>
                      Edit field
                    </button>
                    <button type="button" onClick={() => void manageRates(resource)}>
                      {pricingResourceId === resource.id ? "Close rates" : "Manage rates"}
                    </button>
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
                    <button type="button" onClick={() => setArchivingId(resource.id)}>
                      Archive
                    </button>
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
                onSaved={() => {
                  onScheduleSaved?.();
                  onOperationsChanged?.();
                }}
              />
            ) : null}
            {pricingResourceId === resource.id ? (
              <PitchResourcePricingEditor
                placeId={placeId}
                resourceId={resource.id}
                readOnly={readOnly}
                onSaved={async () => {
                  await loadResources();
                  onOperationsChanged?.();
                }}
              />
            ) : null}
          </article>
        ))}
      </div>
      {!readOnly ? (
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
                {FORMATS.map(([value, label]) => (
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
                {SURFACES.map(([value, label]) => (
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
                {ENVIRONMENTS.map(([value, label]) => (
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
