import { useState, type FormEvent } from "react";
import { Archive } from "lucide-react";
import type {
  PitchResourceCreateInput,
  PitchResourceEnvironment,
  PitchResourceSurfaceType,
} from "@hooma/contracts/pitch";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { PitchSheet } from "./PitchSheet";
import { PitchSlotDurationControl } from "./PitchSlotDurationControl";
import {
  PITCH_ENVIRONMENT_OPTIONS,
  PITCH_FORMAT_OPTIONS,
  PITCH_SURFACE_OPTIONS,
} from "./pitch-resource-labels";
import { usePitchText } from "./use-pitch-text";

/** Form presentation only. The manager owns the draft, existing API and refresh lifecycle. */
export function PitchResourceEditor({
  form,
  editingId,
  saving,
  error,
  onChange,
  onSave,
  onArchive,
  onClose,
}: {
  readonly form: PitchResourceCreateInput;
  readonly editingId: string | null;
  readonly saving: boolean;
  readonly error: string;
  readonly onChange: (form: PitchResourceCreateInput) => void;
  readonly onSave: (event: FormEvent<HTMLFormElement>) => void;
  readonly onArchive: () => void;
  readonly onClose: () => void;
}) {
  const { t } = usePitchText();
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  useDismissibleLayer(() => {
    if (!saving) onClose();
  });
  return (
    <PitchSheet
      title={editingId ? t("editPitchField") : t("addRentableField")}
      closeLabel={t("closePitchEditor")}
      busy={saving}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form className="pitch-sheet-fields" onSubmit={onSave}>
        <label>
          {t("pitchFieldName")}
          <input
            required
            maxLength={120}
            value={form.name}
            onChange={(event) => onChange({ ...form, name: event.target.value })}
          />
        </label>
        <div className="pitch-sheet-fields">
          <label>
            {t("formats")}
            <select
              value={form.format}
              onChange={(event) =>
                onChange({ ...form, format: event.target.value as typeof form.format })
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
            {t("surface")}
            <select
              value={form.surfaceType}
              onChange={(event) =>
                onChange({ ...form, surfaceType: event.target.value as PitchResourceSurfaceType })
              }
            >
              {PITCH_SURFACE_OPTIONS.map(([value]) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("environment")}
            <select
              value={form.environment}
              onChange={(event) =>
                onChange({ ...form, environment: event.target.value as PitchResourceEnvironment })
              }
            >
              {PITCH_ENVIRONMENT_OPTIONS.map(([value]) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </label>
          <PitchSlotDurationControl
            value={form.slotDurationMinutes}
            onChange={(slotDurationMinutes) => onChange({ ...form, slotDurationMinutes })}
          />
        </div>
        <label className="pitch-check">
          <input
            type="checkbox"
            checked={form.floodlit}
            onChange={(event) => onChange({ ...form, floodlit: event.target.checked })}
          />
          {t("pitchFloodlitField")}
        </label>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        <button className="pitch-btn pitch-btn--primary" type="submit" disabled={saving}>
          {saving ? t("savingPitch") : editingId ? t("savePitchField") : t("addPitchField")}
        </button>
        {editingId && !confirmingArchive ? (
          <button
            type="button"
            className="pitch-btn"
            disabled={saving}
            onClick={() => setConfirmingArchive(true)}
          >
            <Archive size={19} aria-hidden="true" />
            {t("archiveField")}
          </button>
        ) : null}
        {editingId && confirmingArchive ? (
          <div className="pitch-sheet-fields" role="group" aria-label={t("archiveField")}>
            <p className="pitch-note">Archive this field? Its rental history will remain.</p>
            <div className="pitch-pair">
              <button type="button" className="pitch-btn" disabled={saving} onClick={onArchive}>
                Confirm archive
              </button>
              <button
                type="button"
                className="pitch-btn"
                disabled={saving}
                onClick={() => setConfirmingArchive(false)}
              >
                Keep field
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </PitchSheet>
  );
}
