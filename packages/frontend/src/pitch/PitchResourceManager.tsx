import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  PitchResourceCreateInput,
  PitchResourceEnvironment,
  PitchResourceSummary,
  PitchResourceSurfaceType,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { formatPitchHourlyRate } from "./pricing";
import { PitchResourcePricingEditor } from "./PitchResourcePricingEditor";
import { PitchWeeklyScheduleEditor } from "./PitchWeeklyScheduleEditor";
import type { PitchSetupEditorTarget } from "./PitchBookingSetup";

type Props = {
  readonly placeId: string;
  readonly readOnly: boolean;
  readonly venueTimeZoneReady: boolean;
  readonly venueTimeZone?: string | null;
  readonly onSetupChanged?: () => void;
  readonly setupEditor?: PitchSetupEditorTarget | null;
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
  venueTimeZone,
  onSetupChanged,
  setupEditor,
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
  const [scheduleResourceId, setScheduleResourceId] = useState<string | null>(null);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const fieldEditor = useRef<HTMLFormElement>(null);
  const scheduleEditor = useRef<HTMLDivElement>(null);
  const pricingEditor = useRef<HTMLDivElement>(null);
  const openedFromSetup = useRef<PitchSetupEditorTarget | null>(null);
  const resourceRead = useRef(0);
  const currentPlace = useRef(placeId);
  currentPlace.current = placeId;

  const loadResources = useCallback(async () => {
    if (currentPlace.current !== placeId) return;
    const read = ++resourceRead.current;
    const isCurrent = () => read === resourceRead.current && currentPlace.current === placeId;
    setError("");
    try {
      const loaded = await api.listResources(placeId);
      if (isCurrent()) setResources(loaded);
    } catch (reason) {
      if (isCurrent()) setError(protectedError(reason, "Unable to load Pitch fields"));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [api, placeId, protectedError]);

  useEffect(() => {
    setLoading(true);
    void loadResources();
    return () => {
      resourceRead.current += 1;
    };
  }, [loadResources]);

  const startEditing = useCallback((resource: PitchResourceSummary) => {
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
  }, []);

  useEffect(() => {
    if (readOnly || !setupEditor || openedFromSetup.current === setupEditor || loading || saving)
      return;
    const { editor, resourceId } = setupEditor;
    const resource = resources.find((item) => item.id === resourceId && !item.archivedAt);
    if (!resource) return;
    if (editor === "field" && scheduleSaving) return;
    if (editor === "field" && editingId !== resourceId) {
      startEditing(resource);
      return;
    }
    if (editor === "schedule" && (!venueTimeZoneReady || scheduleSaving)) return;
    if (editor === "schedule" && scheduleResourceId !== resourceId) {
      setScheduleResourceId(resourceId);
      return;
    }
    if (editor === "pricing" && pricingResourceId !== resourceId) {
      setPricingResourceId(resourceId);
      return;
    }
    const panel = (
      editor === "field" ? fieldEditor : editor === "schedule" ? scheduleEditor : pricingEditor
    ).current;
    if (panel) {
      openedFromSetup.current = setupEditor;
      panel.focus();
    }
  }, [
    editingId,
    loading,
    pricingResourceId,
    readOnly,
    resources,
    saving,
    scheduleResourceId,
    scheduleSaving,
    setupEditor,
    startEditing,
    venueTimeZoneReady,
  ]);

  async function refreshSetup() {
    if (currentPlace.current !== placeId) return;
    onSetupChanged?.();
    await loadResources();
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || saving || scheduleSaving) return;
    setSaving(true);
    setError("");
    try {
      if (editingId) await api.updateResource(placeId, editingId, form);
      else await api.createResource(placeId, form);
      resetForm();
      await refreshSetup();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Pitch field"));
    } finally {
      setSaving(false);
    }
  }

  async function archive(resourceId: string) {
    if (readOnly || saving || scheduleSaving) return;
    setSaving(true);
    setError("");
    try {
      await api.archiveResource(placeId, resourceId);
      setArchivingId(null);
      if (editingId === resourceId) resetForm();
      if (scheduleResourceId === resourceId) setScheduleResourceId(null);
      if (pricingResourceId === resourceId) setPricingResourceId(null);
      await refreshSetup();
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
    <section
      id="pitch-rentable-fields"
      className="panel pitch-resource-manager"
      aria-labelledby="pitch-resources-title"
    >
      <p className="eyebrow">RENTABLE FIELDS</p>
      <h3 id="pitch-resources-title">Pitch resources</h3>
      <p className="muted">
        Each field has its own format, surface and rental duration. Existing fields are not created
        automatically.
      </p>
      {!venueTimeZoneReady ? (
        <p className="status">
          Set the venue country and time zone before configuring operating schedules and
          availability.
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
          <Fragment key={resource.id}>
            <article className="pitch-resource-card">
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
                    <button type="button" onClick={() => void manageRates(resource)}>
                      {pricingResourceId === resource.id ? "Close rates" : "View rates"}
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => startEditing(resource)}>
                        Edit field
                      </button>
                      <button
                        type="button"
                        disabled={!venueTimeZoneReady || saving || scheduleSaving}
                        aria-expanded={scheduleResourceId === resource.id}
                        onClick={() =>
                          setScheduleResourceId((current) =>
                            current === resource.id ? null : resource.id,
                          )
                        }
                      >
                        {scheduleResourceId === resource.id
                          ? "Close opening hours"
                          : "Opening hours"}
                      </button>
                      <button type="button" onClick={() => void manageRates(resource)}>
                        {pricingResourceId === resource.id ? "Close rates" : "Manage rates"}
                      </button>
                      <button type="button" onClick={() => setArchivingId(resource.id)}>
                        Archive
                      </button>
                    </>
                  )}
                </div>
              ) : null}
            </article>
            {scheduleResourceId === resource.id &&
            !readOnly &&
            !resource.archivedAt &&
            venueTimeZoneReady ? (
              <div
                ref={scheduleEditor}
                tabIndex={-1}
                role="region"
                aria-label={`Opening hours for ${resource.name}`}
              >
                <PitchWeeklyScheduleEditor
                  key={`${placeId}:${resource.id}`}
                  placeId={placeId}
                  resourceId={resource.id}
                  name={resource.name}
                  slotDurationMinutes={resource.slotDurationMinutes}
                  venueTimeZone={venueTimeZone ?? null}
                  onSaved={() => onSetupChanged?.()}
                  onSavingChange={setScheduleSaving}
                />
              </div>
            ) : null}
            {pricingResourceId === resource.id && !resource.archivedAt ? (
              <div
                ref={pricingEditor}
                tabIndex={-1}
                role="region"
                aria-label={`Pricing for ${resource.name}`}
              >
                <PitchResourcePricingEditor
                  key={`${placeId}:${resource.id}`}
                  placeId={placeId}
                  resourceId={resource.id}
                  name={resource.name}
                  slotDurationMinutes={resource.slotDurationMinutes}
                  readOnly={readOnly}
                  onSaved={refreshSetup}
                />
              </div>
            ) : null}
          </Fragment>
        ))}
      </div>
      {!readOnly ? (
        <form
          ref={fieldEditor}
          tabIndex={-1}
          className="pitch-resource-form"
          onSubmit={(event) => void save(event)}
        >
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
