import { PencilLine } from "lucide-react";
import { usePitchText } from "./use-pitch-text";
import { HoomaBackIcon } from "@hooma/ui/shell";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PitchManagementState } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchCapabilityOnboarding } from "./PitchCapabilityOnboarding";
import { PitchManageDashboard } from "./PitchManageDashboard";
import { PitchPhotoManager } from "./PitchPhotoManager";
import { PitchResourceManager } from "./PitchResourceManager";
import { PitchFieldSettings } from "./PitchFieldSettings";
import { PitchSheet } from "./PitchSheet";
import { PitchSetupChecklist } from "./PitchSetupChecklist";
import {
  PitchVenueLocationEditor,
  PitchVenueLocationInitializer,
} from "./PitchVenueLocationEditor";
import { usePitchManageSection, type PitchManageSection } from "./pitch-manage-sections";
import { usePitchAwaitingCount } from "./usePitchAwaitingCount";
import { PitchOwnerCalendar } from "./PitchOwnerCalendar";
import { PitchBookingManagement } from "./PitchBookingManagement";
import { usePitchOwnerOperations } from "./usePitchOwnerOperations";

const SECTION_TITLE = {
  reservations: "manageReservations",
  calendar: "manageCalendar",
  fields: "manageRentableFields",
  pricing: "managePricing",
  hours: "manageOpeningHours",
  setup: "manageSetup",
  gallery: "managePitchGallery",
  location: "manageLocation",
} as const satisfies Record<PitchManageSection, string>;

export function PitchManagePage() {
  const { t } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const placeId = new URLSearchParams(window.location.search).get("placeId");
  const [management, setManagement] = useState<PitchManagementState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { section, open: openSection } = usePitchManageSection(placeId ?? "");
  const operations = usePitchOwnerOperations(
    api,
    placeId ?? "",
    Boolean(placeId && management?.place.id === placeId && management.approvedPitch),
    protectedError,
  );

  const awaiting = usePitchAwaitingCount(
    api,
    placeId ?? "",
    Boolean(
      placeId &&
      management?.place.id === placeId &&
      management.approvedPitch &&
      management.verifiedOwnership,
    ),
    operations.bookingsEpoch,
    protectedError,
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
  const activeFieldCount = operations.resources
    ? operations.resources.filter((resource) => !resource.archivedAt).length
    : null;
  const owner = Boolean(management?.verifiedOwnership);
  // A section opens only when its component is permitted for this venue and viewer.
  const visibleSection: PitchManageSection | null =
    !section || !management
      ? null
      : section === "gallery"
        ? section
        : section === "location" || section === "calendar" || section === "reservations"
          ? approved || section === "location"
            ? owner
              ? section
              : null
            : null
          : approved
            ? section
            : null;
  const readOnly = !owner;

  return (
    <div className="hooma-lane--content">
      <section className="pitch-owner-page pitch-manage-page">
        <header className="pitch-owner-header">
          <a
            className="pitch-owner-header__back"
            href={placeId ? `/pitch/${encodeURIComponent(placeId)}` : "/pitch"}
          >
            <HoomaBackIcon /> {t("pitchBack")}
          </a>
          <h1>{t("managePitchTitle")}</h1>
          {approved && owner && management ? (
            <a
              className="pitch-owner-header__icon"
              href={`/pitch/edit?placeId=${encodeURIComponent(management.place.id)}`}
              aria-label={t("editPitchTitle")}
            >
              <PencilLine size={20} />
            </a>
          ) : (
            <span className="pitch-owner-header__spacer" aria-hidden="true" />
          )}
        </header>
        {error ? <p className="error">{error}</p> : null}
        {management ? (
          <>
            {owner ? (
              <PitchVenueLocationInitializer place={management.place} onSaved={loadManagement} />
            ) : null}
            <PitchManageDashboard
              management={management}
              activeFieldCount={activeFieldCount}
              awaiting={awaiting}
              onOpen={openSection}
            />

            {pending ? (
              <section className="panel pitch-owner-state">
                <p className="eyebrow">PENDING REVIEW</p>
                <p>{pending.summary}</p>
                <p className="muted">
                  Current public Pitch details remain unchanged until approval.
                </p>
              </section>
            ) : null}

            {!pending && rejected ? (
              <section className="panel pitch-owner-state">
                <p className="eyebrow">LATEST UPDATE REJECTED</p>
                <p>{rejected.summary}</p>
                {rejected.reviewNote ? (
                  <p className="muted">App review note: {rejected.reviewNote}</p>
                ) : null}
              </section>
            ) : null}

            {approved && !owner ? (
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
            {visibleSection ? (
              <PitchSheet
                key={visibleSection}
                title={t(SECTION_TITLE[visibleSection])}
                onClose={() => openSection(null)}
              >
                {visibleSection === "gallery" ? (
                  <PitchPhotoManager
                    place={management.place}
                    maxImages={management.verifiedOwnership ? 3 : 6}
                    onChanged={loadManagement}
                  />
                ) : null}
                {visibleSection === "location" ? (
                  <PitchVenueLocationEditor place={management.place} onSaved={loadManagement} />
                ) : null}
                {visibleSection === "setup" ? (
                  <PitchSetupChecklist
                    key={management.place.id}
                    scheduleVersion={operations.scheduleVersion}
                    placeId={management.place.id}
                    countryCode={management.place.countryCode}
                    timeZone={management.place.timezone}
                    resources={operations.resources}
                    onOpenSection={openSection}
                  />
                ) : null}
                {visibleSection === "fields" ? (
                  <PitchResourceManager
                    placeId={management.place.id}
                    resources={operations.resources}
                    loadError={operations.resourcesError}
                    onFieldsChanged={operations.fieldsChanged}
                    readOnly={readOnly}
                    venueTimeZoneReady={Boolean(
                      management.place.countryCode && management.place.timezone,
                    )}
                  />
                ) : null}
                {visibleSection === "pricing" || visibleSection === "hours" ? (
                  <PitchFieldSettings
                    key={visibleSection}
                    view={visibleSection}
                    placeId={management.place.id}
                    resources={operations.resources}
                    loadError={operations.resourcesError}
                    onFieldsChanged={operations.fieldsChanged}
                    onHoursChanged={operations.hoursChanged}
                    readOnly={readOnly}
                  />
                ) : null}
                {visibleSection === "reservations" ? (
                  <PitchBookingManagement
                    api={api}
                    placeId={management.place.id}
                    refreshEpoch={operations.bookingsEpoch}
                    onChanged={operations.paymentConfirmed}
                  />
                ) : null}
                {visibleSection === "calendar" ? (
                  <PitchOwnerCalendar
                    placeId={management.place.id}
                    venueTimeZone={management.place.timezone}
                    resources={operations.resources}
                    resourcesError={operations.resourcesError}
                    refreshEpoch={operations.calendarEpoch}
                    onBlocksChanged={operations.blocksChanged}
                    onPaymentConfirmed={operations.paymentConfirmed}
                  />
                ) : null}
              </PitchSheet>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
