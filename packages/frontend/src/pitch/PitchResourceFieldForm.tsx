import { useState, type FormEvent } from "react";
import type {
  PitchResourceCreateInput,
  PitchResourceEnvironment,
  PitchResourceSummary,
  PitchResourceSurfaceType,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { PitchSlotDurationControl } from "./PitchSlotDurationControl";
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
export function formatPitchFieldFormat(value: string): string {
  return FORMATS.find(([format]) => format === value)?.[1] ?? value;
}

export function PitchResourceFieldForm({
  resource,
  onSave,
  onSavingChange,
}: {
  readonly resource: PitchResourceSummary | null;
  readonly onSave: (form: PitchResourceCreateInput) => Promise<void>;
  readonly onSavingChange: (saving: boolean) => void;
}) {
  const { protectedError } = useHoomaFrontend();
  const [form, setForm] = useState<PitchResourceCreateInput>({
    name: resource?.name ?? "",
    format: resource?.format ?? "FIVE_V_FIVE",
    surfaceType: resource?.surfaceType ?? "ARTIFICIAL_TURF",
    environment: resource?.environment ?? "OUTDOOR",
    floodlit: resource?.floodlit ?? false,
    slotDurationMinutes: resource?.slotDurationMinutes ?? 60,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    onSavingChange(true);
    setError("");
    try {
      await onSave(form);
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Pitch field"));
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  return (
    <form
      className="pitch-resource-form hooma-canvas-fields"
      onSubmit={(event) => void save(event)}
    >
      <h3>{resource ? "Edit field" : "Add a rentable field"}</h3>
      <label>
        Field name
        <input
          required
          disabled={saving}
          maxLength={120}
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
      </label>
      <div className="pitch-resource-form__grid">
        <label>
          Football format
          <select
            disabled={saving}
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
            disabled={saving}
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
            disabled={saving}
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
      </div>
      <PitchSlotDurationControl
        disabled={saving}
        value={form.slotDurationMinutes}
        onChange={(slotDurationMinutes) => setForm({ ...form, slotDurationMinutes })}
      />
      <label className="pitch-resource-form__checkbox">
        <input
          type="checkbox"
          disabled={saving}
          checked={form.floodlit}
          onChange={(event) => setForm({ ...form, floodlit: event.target.checked })}
        />
        Floodlit field
      </label>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="pitch-resource-form__actions">
        <button
          className="hooma-outline-control hooma-action hooma-outline-control--primary"
          type="submit"
          disabled={saving}
        >
          {saving ? "Saving…" : resource ? "Save field" : "Add field"}
        </button>
      </div>
    </form>
  );
}
