import { HoomaBackIcon } from "@hooma/ui/shell";
import { Link } from "react-router-dom";
import { Eye } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ManagedPlaceSummary } from "@hooma/contracts/places";
import type { PlaceUpdateInput } from "@hooma/contracts/places";
import type { PitchListingEditorState } from "@hooma/contracts/pitch";
import {
  PitchListingDetailsFields,
  completePitchListingDetails,
  emptyPitchListingDetails,
  type PitchListingDetailsDraft,
} from "./PitchListingDetailsFields";
import { usePitchText } from "./use-pitch-text";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "../places/api";
import { PlaceForm } from "../places/PlaceForm";
import { createPitchApi } from "./api";

export function PitchListingEditPage() {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const placeId = new URLSearchParams(window.location.search).get("placeId") ?? "";
  const [step, setStep] = useState<"overview" | "listing">("overview");
  const [editorState, setEditorState] = useState<PitchListingEditorState | null>(null);
  const [pending, setPending] = useState(false);
  const [summaryPending, setSummaryPending] = useState(false);
  const [summary, setSummary] = useState("");
  const [details, setDetails] = useState<PitchListingDetailsDraft>(emptyPitchListingDetails);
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
    setStep("overview");
    void pitchApi
      .getListingEditor(placeId)
      .then((value) => {
        if (!active) return;
        setEditorState(value);
        setSummary(value.summary ?? "");
        setDetails(value.listingDetails ?? emptyPitchListingDetails());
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
      setNotice(t("listingSaved"));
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
      const listingDetails = completePitchListingDetails(details);
      const hasDetails = Boolean(
        details.environment ||
        details.surfaceType ||
        details.formats.length ||
        details.facilities.length,
      );
      if (hasDetails && !listingDetails) {
        setSummaryError(t("selectOneFormat"));
        return;
      }
      const updated = await pitchApi.updateListingSummary(placeId, {
        summary: summary.trim(),
        ...(listingDetails ? { listingDetails } : {}),
      });
      setSummary(updated.summary);
      setEditorState((current) =>
        current ? { ...current, listingDetails: updated.listingDetails } : current,
      );
      setSummaryNotice(t("overviewSaved"));
      setStep("listing");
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
      <section className="pitch-owner-page pitch-listing-editor">
        <header className="pitch-owner-header">
          <Link
            className="pitch-owner-header__back"
            to={
              editorState?.role !== "VERIFIED_OWNER"
                ? `/pitch/${encodeURIComponent(place.id)}`
                : `/pitch/manage?placeId=${encodeURIComponent(place.id)}`
            }
          >
            <HoomaBackIcon />
            {editorState?.role !== "VERIFIED_OWNER" ? t("back") : t("managePitchShort")}
          </Link>
          <h1>{t("editPitchTitle")}</h1>
          <Link
            className="pitch-owner-header__icon"
            to={`/pitch/${encodeURIComponent(place.id)}`}
            aria-label={t("manageViewPitch")}
          >
            <Eye size={20} />
          </Link>
        </header>
        <div className="pitch-listing-editor__intro">
          <h2 dir="auto">{place.name}</h2>
          <p>{t("editPitchDescription")}</p>
        </div>
        {editorState?.role !== "PLATFORM_ADMIN" ? (
          <nav className="pitch-listing-editor__steps" aria-label={t("sections")}>
            <button
              type="button"
              aria-pressed={step === "overview"}
              onClick={() => setStep("overview")}
            >
              <span>1</span>
              {t("pitchOverview")}
            </button>
            <button
              type="button"
              aria-pressed={step === "listing"}
              onClick={() => setStep("listing")}
            >
              <span>2</span>
              {t("publicPitchListing")}
            </button>
          </nav>
        ) : null}
        {editorState?.role !== "PLATFORM_ADMIN" ? (
          <form
            className="pitch-listing-summary-editor"
            hidden={step !== "overview"}
            onSubmit={(event) => void saveSummary(event)}
          >
            <h3>{t("pitchOverview")}</h3>
            <label className="hooma-touch-field">
              <span>{t("pitchShortDescription")}</span>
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
            <PitchListingDetailsFields value={details} onChange={setDetails} />
            <p className="pitch-listing-editor__note">{t("pitchListingFactsNote")}</p>
            <button className="pitch-owner-primary" type="submit" disabled={summaryPending}>
              {summaryPending ? t("savingPitch") : t("savePitchOverview")}
            </button>
            {summaryError ? (
              <p className="error" role="alert">
                {summaryError}
              </p>
            ) : null}
          </form>
        ) : null}
        <div
          className="pitch-listing-editor__listing"
          hidden={editorState?.role !== "PLATFORM_ADMIN" && step !== "listing"}
        >
          <PlaceForm
            key={place.id}
            metadataOnly
            autoFillGeography
            presentation="compact"
            showMenu={false}
            showCountry
            wording={{
              identity: t("venueIdentity"),
              name: t("pitchNameLabel"),
              category: t("pitchCategoryLabel"),
              categoryDefault: t("footballPitchCategory"),
              description: t("pitchDescriptionLabel"),
              contact: t("contact"),
              location: t("manageLocation"),
              houma: t("hoomaNeighborhood"),
              advancedCoordinates: t("advancedCoordinates"),
            }}
            initialPlace={place}
            submitLabel={t("savePitchListing")}
            pending={pending}
            onSubmit={save}
          />
        </div>
        {summaryNotice ? (
          <p role="status" className="success">
            {summaryNotice}
          </p>
        ) : null}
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
