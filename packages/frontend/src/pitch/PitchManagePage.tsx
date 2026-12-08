import { useCallback, useEffect, useMemo, useState } from "react";
import type { PitchManagementState, PitchResourceSummary } from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchCapabilityOnboarding } from "./PitchCapabilityOnboarding";
import { PitchPhotoManager } from "./PitchPhotoManager";
import { PitchResourceManager } from "./PitchResourceManager";
import { PitchSetupChecklist } from "./PitchSetupChecklist";
import { PitchVenueLocationEditor } from "./PitchVenueLocationEditor";
import { PitchOwnerCalendar } from "./PitchOwnerCalendar";
import { formatPitchHourlyRate } from "./pricing";
import { PitchBookingManagement } from "./PitchBookingManagement";

function priceLabel(hourlyRateMinor: number | null, currency: string | null) {
  if (hourlyRateMinor === null || !isCashCurrency(currency)) {
    return "Pricing unavailable in this historical submission";
  }
  return `${formatPitchHourlyRate(hourlyRateMinor, currency)} ${currency} / hour`;
}

export function PitchManagePage() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const placeId = new URLSearchParams(window.location.search).get("placeId");
  const [management, setManagement] = useState<PitchManagementState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadedResources, setLoadedResources] = useState<{
    readonly placeId: string;
    readonly resources: readonly PitchResourceSummary[];
  } | null>(null);
  const [scheduleVersion, setScheduleVersion] = useState(0);
  // The one refresh authority for owner daily operations: calendar, booking list and field list.
  const [operationsEpoch, setOperationsEpoch] = useState(0);
  const refreshOperations = useCallback(() => setOperationsEpoch((epoch) => epoch + 1), []);
  const handleScheduleSaved = useCallback(() => setScheduleVersion((version) => version + 1), []);
  const handleResourcesLoaded = useCallback(
    (loadedPlaceId: string, resources: readonly PitchResourceSummary[]) =>
      setLoadedResources({ placeId: loadedPlaceId, resources }),
    [],
  );

  const loadManagement = useCallback(async () => {
    if (!placeId) {
      setManagement(null);
      setError("Choose a Pitch you own from its detail page first.");
      return;
    }
    setError("");
    try {
      setManagement(await api.manage(placeId));
    } catch (reason) {
      setManagement(null);
      setError(protectedError(reason, "Unable to load Pitch management"));
    }
  }, [api, placeId, protectedError]);

  useEffect(() => {
    setLoading(true);
    void loadManagement().finally(() => setLoading(false));
  }, [loadManagement]);

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading Pitch management…</p>
      </div>
    );

  const approved = management?.approvedPitch ?? null;
  const pending = management?.pendingApplication ?? null;
  const rejected = management?.latestRejectedApplication ?? null;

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
                  {approved.summary ? <p>{approved.summary}</p> : null}
                  <p className="muted">
                    Customers see the lowest price among your fields. Set each field&apos;s rate in
                    Pitch resources below; edit the public description from the Pitch page.
                  </p>
                </>
              ) : (
                <p className="muted">No approved Pitch rental profile is currently public.</p>
              )}
            </section>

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

            <PitchPhotoManager
              place={management.place}
              maxImages={management.verifiedOwnership ? 3 : 6}
              onChanged={loadManagement}
            />

            {management.verifiedOwnership ? (
              <PitchVenueLocationEditor place={management.place} onSaved={loadManagement} />
            ) : null}

            {approved && !management.verifiedOwnership ? (
              <p className="muted">
                Platform admin access is view-only for verified-owner Pitch operations.
              </p>
            ) : null}
            {!approved ? (
              <PitchCapabilityOnboarding
                key={pending?.id ?? "initial-pitch-capability"}
                management={management}
                onSubmitted={loadManagement}
              />
            ) : null}
            {approved ? (
              <PitchSetupChecklist
                key={management.place.id}
                scheduleVersion={scheduleVersion}
                placeId={management.place.id}
                countryCode={management.place.countryCode}
                timeZone={management.place.timezone}
                resources={
                  loadedResources?.placeId === management.place.id
                    ? loadedResources.resources
                    : null
                }
              />
            ) : null}
            {approved ? (
              <PitchResourceManager
                placeId={management.place.id}
                onResourcesLoaded={handleResourcesLoaded}
                onScheduleSaved={handleScheduleSaved}
                onOperationsChanged={refreshOperations}
                readOnly={!management.verifiedOwnership}
                venueTimeZoneReady={Boolean(
                  management.place.countryCode && management.place.timezone,
                )}
              />
            ) : null}
            {approved && management.verifiedOwnership ? (
              <>
                <PitchBookingManagement
                  placeId={management.place.id}
                  refreshEpoch={operationsEpoch}
                  onOperationsChanged={refreshOperations}
                />
                <PitchOwnerCalendar
                  placeId={management.place.id}
                  venueTimeZone={management.place.timezone}
                  refreshEpoch={operationsEpoch}
                  onOperationsChanged={refreshOperations}
                />
              </>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
