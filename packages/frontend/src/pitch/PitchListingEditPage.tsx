import { useEffect, useMemo, useState } from "react";
import type { ManagedPlaceSummary } from "@hooma/contracts/places";
import type { PlaceUpdateInput } from "@hooma/contracts/places";
import type { PitchListingEditorState } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { PlaceForm } from "../places/PlaceForm";
import { createPitchApi } from "./api";

export function PitchListingEditPage() {
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const placeId = new URLSearchParams(window.location.search).get("placeId") ?? "";
  const [editorState, setEditorState] = useState<PitchListingEditorState | null>(null);
  const [pending, setPending] = useState(false);
  const [summaryPending, setSummaryPending] = useState(false);
  const [summary, setSummary] = useState("");
  const [notice, setNotice] = useState("");
  const [summaryNotice, setSummaryNotice] = useState("");
  const [error, setError] = useState("");
  const [summaryError, setSummaryError] = useState("");

  useEffect(() => {
    if (!placeId) {
      setError("Pitch listing not found");
      return;
    }
    let active = true;
    void pitchApi
      .getListingEditor(placeId)
      .then((value) => {
        if (!active) return;
        setEditorState(value);
        setSummary(value.summary ?? "");
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to open Pitch listing"));
      });
    return () => {
      active = false;
    };
  }, [pitchApi, placeId, protectedError]);

  async function save(input: PlaceUpdateInput) {
    if (!placeId || pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const updated = await placesApi.updatePitchListing(placeId, input);
      setEditorState((current) => (current ? { ...current, place: updated } : current));
      setNotice("Pitch listing saved.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Pitch listing"));
    } finally {
      setPending(false);
    }
  }

  async function saveSummary(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!placeId || summaryPending) return;
    setSummaryPending(true);
    setSummaryError("");
    setSummaryNotice("");
    try {
      const updated = await pitchApi.updateListingSummary(placeId, { summary: summary.trim() });
      setSummary(updated.summary);
      setSummaryNotice("Pitch overview saved.");
    } catch (reason) {
      setSummaryError(protectedError(reason, "Unable to save Pitch overview"));
    } finally {
      setSummaryPending(false);
    }
  }

  const place: ManagedPlaceSummary | null = editorState
    ? {
        ...editorState.place,
        moderationStatus: "APPROVED",
        archivedAt: null,
      }
    : null;

  if (!place)
    return (
      <div className="hooma-lane--content">
        <p className={error ? "error" : "status"}>{error || "Loading Pitch listing…"}</p>
      </div>
    );

  return (
    <div className="hooma-lane--content">
      <section className="place-page place-form-page">
        <a className="place-back-link" href={`/pitch/${encodeURIComponent(place.id)}`}>
          ← {place.name}
        </a>
        <header className="place-page__header place-form-page__header">
          <div>
            <p className="eyebrow">PITCH LISTING</p>
            <h1>Edit Pitch</h1>
            <p>Update the public venue details. Pitch ownership and operations stay separate.</p>
          </div>
        </header>
        {editorState?.role === "VERIFIED_OWNER" ? (
          <a
            className="hooma-outline-control hooma-outline-control--primary"
            href={`/pitch/manage?placeId=${encodeURIComponent(place.id)}#pitch-booking-setup-title`}
          >
            Set up bookings
          </a>
        ) : null}
        {editorState?.role !== "PLATFORM_ADMIN" ? (
          <form
            className="pitch-listing-summary-editor panel"
            onSubmit={(event) => void saveSummary(event)}
          >
            <label className="hooma-field">
              <span>Pitch overview</span>
              <textarea
                name="summary"
                rows={4}
                minLength={10}
                maxLength={1500}
                required
                value={summary}
                onChange={(event) => setSummary(event.currentTarget.value)}
              />
            </label>
            <p className="muted">
              Public listing text only. Resource pricing, schedules, reservations, and payment
              confirmation stay with the verified owner.
            </p>
            <button type="submit" disabled={summaryPending}>
              {summaryPending ? "Saving…" : "Save Pitch overview"}
            </button>
            {summaryNotice ? (
              <p className="success" role="status">
                {summaryNotice}
              </p>
            ) : null}
            {summaryError ? (
              <p className="error" role="alert">
                {summaryError}
              </p>
            ) : null}
          </form>
        ) : null}
        <PlaceForm
          metadataOnly
          showMenu={false}
          initialPlace={place}
          submitLabel="Save Pitch listing"
          pending={pending}
          onSubmit={save}
        />
        {notice ? (
          <p className="success" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </div>
  );
}
