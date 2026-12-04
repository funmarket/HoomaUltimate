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
  const [loading, setLoading] = useState(true);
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
  const activeEditor = setupEditor?.placeId === placeId ? (setupEditor?.target ?? null) : null;

  function openEditor(target: PitchSetupEditorTarget) {
    if (!placeId || activeEditor) return;
    editorOpener.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setVenueNotice("");
    setSetupEditor({ placeId, target });
  }

  function closeEditor() {
    const opener = editorOpener.current;
    setSetupEditor(null);
    window.setTimeout(() => {
      if (opener?.isConnected && !opener.matches(":disabled")) opener.focus();
      else document.getElementById("pitch-booking-setup-title")?.focus();
    });
  }

  const refreshSetup = useCallback(() => setSetupRevision((previous) => previous + 1), []);

  const loadManagement = useCallback(async () => {
    const read = ++managementRead.current;
    try {
      if (!placeId) {
        setManagement(null);
        setError("Choose a Pitch you own from its detail page first.");
        return;
      }
      setError("");
      const data = await api.manage(placeId);
      if (read === managementRead.current) setManagement(data);
    } catch (reason) {
      if (read !== managementRead.current) return;
      setManagement(null);
      setError(protectedError(reason, "Unable to load Pitch management"));
    } finally {
      if (read === managementRead.current) setLoading(false);
    }
  }, [api, placeId, protectedError]);

  useEffect(() => {
    setLoading(true);
    void loadManagement();
    return () => {
      managementRead.current += 1;
    };
  }, [loadManagement]);

  const approved = management?.approvedPitch ?? null;
  const resources = usePitchManagedResources(
    api,
    approved ? (management?.place.id ?? null) : null,
    setupRevision,
    protectedError,
  );

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading Pitch management…</p>
      </div>
    );

  const pending = management?.pendingApplication ?? null;
  const rejected = management?.latestRejectedApplication ?? null;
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

            {approved && management.verifiedOwnership ? (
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

            {management.verifiedOwnership && activeEditor?.editor === "venue" ? (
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
                    void loadManagement().then(refreshSetup);
                  }}
                />
              </PitchSetupEditorPanel>
            ) : null}
            {venueNotice ? (
              <p className="success" role="status">
                {venueNotice}
              </p>
            ) : null}
            {management.verifiedOwnership && !approved && !activeEditor ? (
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => openEditor({ editor: "venue" })}
              >
                Set venue location
              </button>
            ) : null}
            {approved ? (
              <PitchResourceManager
                key={management.place.id}
                placeId={management.place.id}
                readOnly={!management.verifiedOwnership}
                venueTimeZoneReady={locationReady}
                venueTimeZone={management.place.timezone}
                onSetupChanged={refreshSetup}
                managedResources={resources}
                setupEditor={activeEditor?.editor === "venue" ? null : activeEditor}
                otherEditorOpen={activeEditor?.editor === "venue"}
                onOpenEditor={openEditor}
                onCloseEditor={closeEditor}
              />
            ) : (
              <PitchCapabilityOnboarding
                key={pending?.id ?? "initial-pitch-capability"}
                management={management}
                onSubmitted={loadManagement}
              />
            )}
            <details className="panel pitch-setup-disclosure">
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
            {approved && management.verifiedOwnership ? (
              <>
                <PitchBookingManagement placeId={management.place.id} />
                <PitchOwnerCalendar
                  placeId={management.place.id}
                  venueTimeZone={management.place.timezone}
                  setupRevision={setupRevision}
                />
              </>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
