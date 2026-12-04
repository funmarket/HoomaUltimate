import { useMemo, useState } from "react";
import type { PitchResourceCreateInput, PitchResourceSummary } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { formatPitchHourlyRate } from "./pricing";
import { PitchResourcePricingEditor } from "./PitchResourcePricingEditor";
import { PitchWeeklyScheduleEditor } from "./PitchWeeklyScheduleEditor";
import { PitchResourceFieldForm, formatPitchFieldFormat } from "./PitchResourceFieldForm";
import { PitchSetupEditorPanel } from "./PitchSetupEditorPanel";
import type { PitchResourceEditorTarget } from "./PitchBookingSetup";
import type { PitchManagedResources } from "./usePitchManagedResources";

type Props = {
  readonly placeId: string;
  readonly readOnly: boolean;
  readonly venueTimeZoneReady: boolean;
  readonly venueTimeZone?: string | null;
  readonly onSetupChanged: () => void;
  readonly managedResources: PitchManagedResources;
  readonly setupEditor: PitchResourceEditorTarget | null;
  readonly otherEditorOpen?: boolean;
  readonly onOpenEditor: (target: PitchResourceEditorTarget) => void;
  readonly onCloseEditor: () => void;
};

export function PitchResourceManager({
  placeId,
  readOnly,
  venueTimeZoneReady,
  venueTimeZone,
  onSetupChanged,
  managedResources,
  setupEditor,
  otherEditorOpen = false,
  onOpenEditor,
  onCloseEditor,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const resources = managedResources.status === "ready" ? managedResources.items : [];
  const loading = managedResources.status === "loading";
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const editor =
    setupEditor &&
    (!readOnly || setupEditor.editor === "pricing" || setupEditor.editor === "manage")
      ? setupEditor
      : null;
  const selected =
    editor && "resourceId" in editor
      ? resources.find((resource) => resource.id === editor.resourceId && !resource.archivedAt)
      : undefined;
  function closeEditor() {
    setArchivingId(null);
    setError("");
    onCloseEditor();
  }

  function complete(message: string) {
    setNotice(message);
    closeEditor();
    onSetupChanged();
  }

  async function saveField(form: PitchResourceCreateInput, resource: PitchResourceSummary | null) {
    if (resource) {
      const { slotDurationMinutes, ...metadata } = form;
      await api.updateResource(placeId, resource.id, {
        ...metadata,
        ...(slotDurationMinutes === resource.slotDurationMinutes ? {} : { slotDurationMinutes }),
      });
    } else {
      await api.createResource(placeId, form);
    }
    complete(resource ? "Field details saved." : "Field added.");
  }

  async function archive(resourceId: string) {
    if (readOnly || saving || editor?.editor !== "manage" || otherEditorOpen) return;
    setSaving(true);
    setError("");
    try {
      await api.archiveResource(placeId, resourceId);
      complete("Field archived. Its rental history remains.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to archive Pitch field"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="pitch-managed-fields">
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {managedResources.status === "failed" ? (
        <>
          <p className="error" role="alert">
            {managedResources.message}
          </p>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={onSetupChanged}
          >
            Retry loading fields
          </button>
        </>
      ) : null}
      {notice ? (
        <p className="success" role="status">
          {notice}
        </p>
      ) : null}
      {editor && editor.editor !== "manage" ? (
        <PitchSetupEditorPanel
          key={"resourceId" in editor ? `${editor.editor}:${editor.resourceId}` : editor.editor}
          label={
            editor.editor === "create"
              ? "Add a rentable field"
              : editor.editor === "field"
                ? `Edit field ${selected?.name ?? ""}`.trim()
                : editor.editor === "schedule"
                  ? `Opening hours for ${selected?.name ?? "field"}`
                  : `Pricing for ${selected?.name ?? "field"}`
          }
          readOnly={readOnly}
          saving={saving}
          onClose={closeEditor}
        >
          {editor.editor === "create" || (editor.editor === "field" && selected) ? (
            <PitchResourceFieldForm
              resource={selected ?? null}
              onSave={(form) => saveField(form, selected ?? null)}
              onSavingChange={setSaving}
            />
          ) : editor.editor === "schedule" && selected && venueTimeZoneReady ? (
            <PitchWeeklyScheduleEditor
              placeId={placeId}
              resourceId={selected.id}
              name={selected.name}
              slotDurationMinutes={selected.slotDurationMinutes}
              venueTimeZone={venueTimeZone ?? null}
              onSaved={() => complete("Weekly opening hours saved.")}
              onSavingChange={setSaving}
            />
          ) : editor.editor === "pricing" && selected ? (
            <PitchResourcePricingEditor
              placeId={placeId}
              resourceId={selected.id}
              name={selected.name}
              slotDurationMinutes={selected.slotDurationMinutes}
              readOnly={readOnly}
              onSavingChange={setSaving}
              onSaved={async () => complete("Rental rates saved.")}
            />
          ) : (
            <p role="status">
              {loading
                ? "Loading fields…"
                : "This editor is not available. Check the selected field and venue location."}
            </p>
          )}
        </PitchSetupEditorPanel>
      ) : null}
      {editor?.editor === "manage" && !otherEditorOpen ? (
        <PitchSetupEditorPanel
          label={readOnly ? "View field rates" : "Add or archive fields"}
          readOnly={readOnly}
          saving={saving}
          onClose={closeEditor}
        >
          {loading ? <p role="status">Loading fields…</p> : null}
          {managedResources.status === "ready" && resources.length === 0 ? (
            <p className="muted">No rentable fields have been added to this Pitch.</p>
          ) : null}
          {!readOnly ? (
            <button
              className="hooma-outline-control hooma-action"
              type="button"
              disabled={saving || managedResources.status !== "ready"}
              onClick={() => onOpenEditor({ editor: "create" })}
            >
              Add field
            </button>
          ) : null}
          <div className="pitch-resource-list">
            {resources.map((resource) => (
              <article className="pitch-resource-card" key={resource.id}>
                <div className="pitch-resource-card__facts">
                  <h4>{resource.name}</h4>
                  <p>
                    {formatPitchFieldFormat(resource.format)} · {resource.slotDurationMinutes} min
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
                    {readOnly ? (
                      <button
                        type="button"
                        onClick={() => onOpenEditor({ editor: "pricing", resourceId: resource.id })}
                      >
                        View rates
                      </button>
                    ) : archivingId === resource.id ? (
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
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setArchivingId(null)}
                        >
                          Keep field
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setArchivingId(resource.id)}
                      >
                        Archive
                      </button>
                    )}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </PitchSetupEditorPanel>
      ) : null}
    </div>
  );
}
