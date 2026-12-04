import { useMemo, useState, type FormEvent } from "react";
import type { ManagedPitchApprovedState } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";

export function PitchOperationalProfileEditor({
  placeId,
  profile,
  reviewPending,
  onSaved,
}: {
  readonly placeId: string;
  readonly profile: ManagedPitchApprovedState;
  readonly reviewPending: boolean;
  readonly onSaved: () => Promise<void>;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [summary, setSummary] = useState(profile.summary ?? "");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const canSave = !reviewPending && !saving;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await api.updateOperationalProfile(placeId, {
        summary,
        hourlyRateMinor: profile.hourlyRateMinor,
        currency: profile.currency,
      });
      setMessage("Pitch details saved.");
      await onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Pitch details"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="panel place-business-form pitch-owner-form"
      onSubmit={(event) => void save(event)}
    >
      <div className="place-business-form__heading">
        <p className="eyebrow">PITCH OPERATIONS</p>
        <h2>Edit listing overview</h2>
        <p className="muted">
          Changes to this approved Pitch profile are saved directly by its verified owner.
        </p>
      </div>

      {reviewPending ? (
        <p className="muted">
          An earlier Pitch application is waiting for review. It remains in the review history;
          resolve it before saving a direct update.
        </p>
      ) : null}

      <label className="place-business-field">
        <span>Pitch offering</span>
        <textarea
          name="summary"
          minLength={10}
          maxLength={1500}
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          disabled={!canSave}
          required
        />
      </label>

      <button type="submit" disabled={!canSave}>
        {saving ? "Saving…" : "Save changes"}
      </button>
      {message ? <p className="status place-business-message">{message}</p> : null}
      {error ? <p className="error place-business-message">{error}</p> : null}
    </form>
  );
}
