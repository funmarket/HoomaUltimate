import { useMemo, useState } from "react";
import { PitchResourceEditor } from "./PitchResourceEditor";
import { usePitchText } from "./use-pitch-text";
import type { PitchResourceCreateInput, PitchResourceSummary } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { pitchFormatLabel } from "./pitch-resource-labels";

type Props = {
  readonly placeId: string;
  readonly readOnly: boolean;
  readonly venueTimeZoneReady: boolean;
  /** The shared field list owned by Manage Pitch; null until the venue's read completes. */
  readonly resources: readonly PitchResourceSummary[] | null;
  readonly loadError: string;
  /** Reload the shared field list and calendar after a field change. */
  readonly onFieldsChanged: () => Promise<void>;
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
  placeId,
  readOnly,
  venueTimeZoneReady,
  resources: sharedResources,
  loadError,
  onFieldsChanged,
}: Props) {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const resources = sharedResources ?? [];
  const [form, setForm] = useState<PitchResourceCreateInput>(EMPTY_FORM);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const loading = sharedResources === null && !loadError;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function startEditing(resource: PitchResourceSummary) {
    setEditingId(resource.id);
    setError("");
    setEditorOpen(true);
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
    setEditorOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || saving) return;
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
      resetForm();
      await onFieldsChanged();
    } catch (reason) {
      setError(protectedError(reason, "Unable to archive Pitch field"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="pitch-sheet-fields">
      {!venueTimeZoneReady ? (
        <p className="status">
          Venue location details are still being set up automatically. Online availability starts
          once they are.
        </p>
      ) : null}
      {(!editorOpen && error) || loadError ? (
        <p className="error" role="alert">
          {(!editorOpen && error) || loadError}
        </p>
      ) : null}
      {loading ? <p className="status">Loading fields…</p> : null}
      {sharedResources !== null && resources.length === 0 ? (
        <p className="muted">No rentable fields have been added to this Pitch.</p>
      ) : null}
      <div className="pitch-sheet-fields">
        {resources.map((resource) => (
          <article className="pitch-row" key={resource.id}>
            <div>
              <strong>{resource.name}</strong>
              <small>
                {pitchFormatLabel(resource.format)} · {resource.slotDurationMinutes} minute slots
                {resource.archivedAt ? " · Archived" : ""}
              </small>
            </div>
            {!resource.archivedAt && !readOnly ? (
              <button
                type="button"
                className="pitch-btn"
                aria-label={`${t("editPitchField")} ${resource.name}`}
                onClick={() => startEditing(resource)}
              >
                {t("editPitchField")}
              </button>
            ) : null}
          </article>
        ))}
      </div>
      {!readOnly ? (
        <button
          className="pitch-btn pitch-btn--primary"
          type="button"
          disabled={saving}
          onClick={() => {
            setError("");
            setForm(EMPTY_FORM);
            setEditingId(null);
            setEditorOpen(true);
          }}
        >
          {t("addRentableField")}
        </button>
      ) : null}
      {!readOnly && editorOpen ? (
        <PitchResourceEditor
          form={form}
          editingId={editingId}
          saving={saving}
          error={error}
          onChange={setForm}
          onSave={(event) => void save(event)}
          onArchive={() => {
            if (editingId) void archive(editingId);
          }}
          onClose={() => {
            if (!saving) {
              resetForm();
              setError("");
            }
          }}
        />
      ) : null}
    </section>
  );
}
