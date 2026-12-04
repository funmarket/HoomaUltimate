import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PitchManagementState } from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
import { useSearchParams } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchCapabilityOnboarding } from "./PitchCapabilityOnboarding";
import { PitchPhotoManager } from "./PitchPhotoManager";
import { PitchOperationalProfileEditor } from "./PitchOperationalProfileEditor";
import { PitchResourceManager } from "./PitchResourceManager";
import { PitchVenueLocationEditor } from "./PitchVenueLocationEditor";
import { PitchOwnerCalendar } from "./PitchOwnerCalendar";
import { formatPitchHourlyRate } from "./pricing";
import { PitchBookingManagement } from "./PitchBookingManagement";
import { PitchBookingSetup, type PitchSetupEditorTarget } from "./PitchBookingSetup";
import { PitchSetupEditorPanel } from "./PitchSetupEditorPanel";
import { usePitchManagedResources } from "./usePitchManagedResources";

function priceLabel(hourlyRateMinor: number | null, currency: string | null) {
  if (hourlyRateMinor === null || !isCashCurrency(currency)) {
    return "Pricing unavailable in this historical submission";
  }
  return `${formatPitchHourlyRate(hourlyRateMinor, currency)} ${currency} / hour`;
}

function venueCountryLabel(code: string) {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function PitchManagePage() {
  const [params] = useSearchParams();
  const placeId = params.get("placeId");
  return <PitchManagement key={placeId ?? ""} placeId={placeId} />;
}

function PitchManagement({ placeId }: { readonly placeId: string | null }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [management, setManagement] = useState<PitchManagementState | null>(null);
  const [checkedApi, setCheckedApi] = useState<typeof api | null>(null);
  const [error, setError] = useState("");
  const [setupRevision, setSetupRevision] = useState(0);
  const [setupEditor, setSetupEditor] = useState<{
    readonly placeId: string;
    readonly target: PitchSetupEditorTarget;
  } | null>(null);
  const [venueSaving, setVenueSaving] = useState(false);
  const [venueNotice, setVenueNotice] = useState("");
  const editorOpener = useRef<HTMLElement | null>(null);
  const managementRead = useRef(0);
  const managementChecked = checkedApi === api;
  const approved = management?.approvedPitch ?? null;
  const resources = usePitchManagedResources(
    api,
    managementChecked && approved ? (management?.place.id ?? null) : null,
    setupRevision,
    protectedError,
  );
  const resourceAccessDenied = resources.status === "failed" && resources.accessDenied;
  const awaitingResources = Boolean(approved && resources.status === "loading");
  const authorityReady = managementChecked && !resourceAccessDenied && !awaitingResources;
  const ownerPanelsVisible = Boolean(management?.verifiedOwnership && !resourceAccessDenied);
  const canManagePitch = authorityReady && ownerPanelsVisible;
  const canInspectRates =
    authorityReady && Boolean(approved) && management?.verifiedOwnership === false;
  const activeEditor =
    authorityReady && setupEditor?.placeId === placeId ? (setupEditor?.target ?? null) : null;

  function openEditor(target: PitchSetupEditorTarget) {
    if (
      !placeId ||
      !authorityReady ||
      (activeEditor && activeEditor.editor !== "manage") ||
      (!canManagePitch &&
        !(canInspectRates && (target.editor === "manage" || target.editor === "pricing")))
    )
      return;
    if (!activeEditor) {
      editorOpener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setVenueNotice("");
    setSetupEditor({ placeId, target });
  }

  function closeEditor() {
    const opener = editorOpener.current;
    const fallback = document.getElementById("pitch-booking-setup-title");
    setSetupEditor(null);
    window.setTimeout(() => {
      if (opener?.isConnected && !opener.matches(":disabled")) opener.focus();
      else if (fallback?.isConnected) fallback.focus();
    });
  }

  const loadManagement = useCallback(async () => {
    const read = ++managementRead.current;
    setCheckedApi(null);
    setSetupRevision((previous) => previous + 1);
    try {
      if (!placeId) {
        setManagement(null);
        setError("Choose a Pitch you own from its detail page first.");
        return;
      }
      setError("");
      const data = await api.manage(placeId);
      if (read !== managementRead.current) return;
      setManagement(data);
      setCheckedApi(api);
      if (!data.verifiedOwnership) setSetupEditor(null);
    } catch (reason) {
      if (read !== managementRead.current) return;
      setManagement(null);
      setSetupEditor(null);
      setError(protectedError(reason, "Unable to load Pitch management"));
    }
  }, [api, placeId, protectedError]);

  const refreshSetup = useCallback(() => void loadManagement(), [loadManagement]);

  useEffect(() => {
    void loadManagement();
    return () => {
      managementRead.current += 1;
    };
  }, [loadManagement]);

  if (!management && !error)
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading Pitch management…</p>
      </div>
    );

  const pending = authorityReady ? (management?.pendingApplication ?? null) : null;
  const rejected = authorityReady ? (management?.latestRejectedApplication ?? null) : null;
  const locationReady = Boolean(management?.place.countryCode && management.place.timezone);

  return (
    <div className="hooma-lane--content">
      <section className="pitch-manage-page">
        <a className="pitch-back-link" href={placeId ? `/pitch/${placeId}` : "/pitch"}>
          ← Pitch
        </a>
        {error ? <p className="error">{error}</p> : null}
        {management ? (
          <>
            <section className="panel pitch-owner-state">
              <p className="eyebrow">CURRENTLY PUBLIC</p>
              <h2>{management.place.name}</h2>
              {approved ? (
                <>
                  <strong>{priceLabel(approved.hourlyRateMinor, approved.currency)}</strong>
                  {approved.summary ? <p>{approved.summary}</p> : null}
                </>
              ) : (
                <p className="muted">No approved Pitch rental profile is currently public.</p>
              )}
            </section>

            {approved && ownerPanelsVisible ? (
              <PitchBookingSetup
                api={api}
                placeId={management.place.id}
                locationReady={locationReady}
                locationLabel={
                  management.place.countryCode && management.place.timezone
                    ? `${venueCountryLabel(management.place.countryCode)} · ${management.place.timezone}`
                    : null
                }
                revision={setupRevision}
                managedResources={resources}
                authorityReady={authorityReady}
                onRetry={refreshSetup}
                editorOpen={Boolean(activeEditor)}
                onOpenEditor={openEditor}
              />
            ) : null}

            {pending ? (
              <section className="panel pitch-owner-state">
                <p className="eyebrow">PENDING REVIEW</p>
                <strong>{priceLabel(pending.hourlyRateMinor, pending.currency)}</strong>
                <p>{pending.summary}</p>
                <p className="muted">
                  Current public Pitch details remain unchanged until approval.
                </p>
              </section>
            ) : null}

            {!pending && rejected ? (
              <section className="panel pitch-owner-state">
                <p className="eyebrow">LATEST UPDATE REJECTED</p>
                <strong>{priceLabel(rejected.hourlyRateMinor, rejected.currency)}</strong>
                <p>{rejected.summary}</p>
                {rejected.reviewNote ? (
                  <p className="muted">App review note: {rejected.reviewNote}</p>
                ) : null}
              </section>
            ) : null}

            {canManagePitch && activeEditor?.editor === "venue" ? (
              <PitchSetupEditorPanel
                label="Edit venue location"
                saving={venueSaving}
                onClose={closeEditor}
              >
                <PitchVenueLocationEditor
                  key={management.place.id}
                  place={management.place}
                  onSavingChange={setVenueSaving}
                  onSaved={() => {
                    setVenueNotice("Venue time zone saved.");
                    closeEditor();
                    refreshSetup();
                  }}
                />
              </PitchSetupEditorPanel>
            ) : null}
            {venueNotice ? (
              <p className="success" role="status">
                {venueNotice}
              </p>
            ) : null}
            {canManagePitch && !approved && !activeEditor ? (
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => openEditor({ editor: "venue" })}
              >
                Set venue location
              </button>
            ) : null}
            {canInspectRates && !activeEditor ? (
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => openEditor({ editor: "manage" })}
              >
                View field rates
              </button>
            ) : null}
            {approved ? (
              <PitchResourceManager
                key={management.place.id}
                placeId={management.place.id}
                readOnly={!canManagePitch}
                venueTimeZoneReady={locationReady}
                venueTimeZone={management.place.timezone}
                onSetupChanged={refreshSetup}
                managedResources={resources}
                setupEditor={activeEditor?.editor === "venue" ? null : activeEditor}
                otherEditorOpen={activeEditor?.editor === "venue"}
                onOpenEditor={openEditor}
                onCloseEditor={closeEditor}
              />
            ) : authorityReady ? (
              <PitchCapabilityOnboarding
                key={pending?.id ?? "initial-pitch-capability"}
                management={management}
                onSubmitted={loadManagement}
              />
            ) : null}
            {!resourceAccessDenied ? (
              <details
                className="panel pitch-setup-disclosure"
                inert={!authorityReady || undefined}
              >
                <summary>Venue listing and photos</summary>
                <PitchPhotoManager
                  place={management.place}
                  maxImages={management.verifiedOwnership ? 3 : 6}
                  onChanged={loadManagement}
                />
                {approved && management.verifiedOwnership ? (
                  <PitchOperationalProfileEditor
                    key={approved.id}
                    placeId={management.place.id}
                    profile={approved}
                    reviewPending={Boolean(pending)}
                    onSaved={loadManagement}
                  />
                ) : null}
                {!management.verifiedOwnership ? (
                  <p className="muted">
                    Platform admin access is view-only for verified-owner Pitch operations. Venue
                    country and time zone: {management.place.countryCode ?? "not set"} ·{" "}
                    {management.place.timezone ?? "not set"}
                  </p>
                ) : null}
              </details>
            ) : null}
            {approved && ownerPanelsVisible ? (
              <>
                {canManagePitch ? <PitchBookingManagement placeId={management.place.id} /> : null}
                <PitchOwnerCalendar
                  placeId={management.place.id}
                  venueTimeZone={management.place.timezone}
                  setupRevision={setupRevision}
                  managedResources={resources}
                />
              </>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
