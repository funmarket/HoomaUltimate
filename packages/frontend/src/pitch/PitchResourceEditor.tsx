import { useEffect, useId, useRef, type FormEvent } from "react";
import { X } from "lucide-react";
import type {
  PitchResourceCreateInput,
  PitchResourceEnvironment,
  PitchResourceSurfaceType,
} from "@hooma/contracts/pitch";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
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
  onClose,
}: {
  readonly form: PitchResourceCreateInput;
  readonly editingId: string | null;
  readonly saving: boolean;
  readonly error: string;
  readonly onChange: (form: PitchResourceCreateInput) => void;
  readonly onSave: (event: FormEvent<HTMLFormElement>) => void;
  readonly onClose: () => void;
}) {
  const { t } = usePitchText();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useDismissibleLayer(() => {
    if (!saving) onClose();
  });
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (typeof element.showModal === "function") element.showModal();
    else element.open = true;
    return () => {
      if (typeof element.showModal === "function" && element.open) element.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="pitch-resource-editor"
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="pitch-resource-editor__body">
        <header className="pitch-resource-editor__header">
          <h2 id={title}>{editingId ? t("editPitchField") : t("addRentableField")}</h2>
          <button
            type="button"
            className="pitch-owner-header__icon"
            onClick={onClose}
            disabled={saving}
            aria-label={t("closePitchEditor")}
          >
            <X size={20} />
          </button>
        </header>
        <form className="pitch-resource-form" onSubmit={onSave}>
          <label>
            {t("pitchFieldName")}
            <input
              required
              maxLength={120}
              value={form.name}
              onChange={(event) => onChange({ ...form, name: event.target.value })}
            />
          </label>
          <div className="pitch-resource-form__grid">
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
          <label className="pitch-resource-form__checkbox">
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
          <div className="pitch-resource-form__actions">
            <button type="submit" disabled={saving}>
              {saving ? t("savingPitch") : editingId ? t("savePitchField") : t("addPitchField")}
            </button>
            {editingId ? (
              <button type="button" disabled={saving} onClick={onClose}>
                {t("closePitchEditor")}
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </dialog>
  );
}
