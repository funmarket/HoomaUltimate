import type { ReactNode } from "react";
import { usePitchText } from "./use-pitch-text";
import type { PitchManagementState } from "@hooma/contracts/pitch";
import {
  CalendarIcon,
  CheckCircleIcon,
  ChecklistIcon,
  ChevronRightIcon,
  ClockIcon,
  FootballIcon,
  ImageIcon,
  InfoIcon,
  PinIcon,
  TicketIcon,
  WalletIcon,
} from "../ui/HoomaIcons";
import type { PitchManageSection } from "./pitch-manage-sections";
import type { PitchAwaitingCount } from "./usePitchAwaitingCount";

type Props = {
  readonly management: PitchManagementState;
  /** Active rentable fields; null while the shared field list is loading. */
  readonly activeFieldCount: number | null;
  readonly awaiting: PitchAwaitingCount;
  readonly onOpen: (section: PitchManageSection) => void;
};

function statusLabel(
  management: PitchManagementState,
  t: ReturnType<typeof usePitchText>["t"],
): string {
  if (management.approvedPitch) return t("manageCurrentlyPublic");
  if (management.pendingApplication) return t("managePendingReview");
  return t("manageNotPublic");
}

function Tile({
  section,
  icon,
  title,
  detail,
  onOpen,
}: {
  readonly section: PitchManageSection;
  readonly icon: ReactNode;
  readonly title: string;
  readonly detail: string;
  readonly onOpen: (section: PitchManageSection) => void;
}) {
  return (
    <button
      type="button"
      className="pitch-manage-tile"
      data-pitch-manage-entry={section}
      onClick={() => onOpen(section)}
    >
      <span className="pitch-manage-tile__icon">{icon}</span>
      <strong>{title}</strong>
      <span className="pitch-manage-tile__detail">{detail}</span>
      <ChevronRightIcon size={17} className="pitch-manage-tile__chevron" />
    </button>
  );
}

function Row({
  icon,
  title,
  detail,
  section,
  href,
  onOpen,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly detail: string;
  readonly section?: PitchManageSection;
  readonly href?: string;
  readonly onOpen: (section: PitchManageSection) => void;
}) {
  const content = (
    <>
      <span className="pitch-manage-row__icon">{icon}</span>
      <span className="pitch-manage-row__text">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
      <ChevronRightIcon size={18} className="pitch-manage-row__chevron" />
    </>
  );
  return href ? (
    <a className="pitch-manage-row" href={href} data-pitch-manage-entry="information">
      {content}
    </a>
  ) : (
    <button
      type="button"
      className="pitch-manage-row"
      data-pitch-manage-entry={section}
      onClick={() => section && onOpen(section)}
    >
      {content}
    </button>
  );
}

/**
 * The Manage Pitch dashboard: a compact organization of the existing management sections. It owns
 * no data and no mutation; every entry opens the existing component that does.
 */
export function PitchManageDashboard({ management, activeFieldCount, awaiting, onOpen }: Props) {
  const { t } = usePitchText();
  const { place, verifiedOwnership } = management;
  const approved = Boolean(management.approvedPitch);
  const cover = place.images[0]?.imageUrl ?? place.imageUrl;
  const where = [place.houma, place.city].filter(Boolean).join(", ") || place.address;
  const waiting = awaiting.count;

  return (
    <>
      <section className="pitch-manage-overview" aria-label={t("manageVenueOverview")}>
        <div className="pitch-manage-overview__media">
          {cover ? (
            <img src={cover} alt="" />
          ) : (
            <div className="pitch-manage-overview__empty">
              <img src="/brand/hooma-wordmark.webp" alt="" />
              <span>{t("noPhoto")}</span>
            </div>
          )}
          <p className="pitch-manage-overview__status">{statusLabel(management, t)}</p>
        </div>
        <div className="pitch-manage-overview__body">
          <h2 dir="auto">{place.name}</h2>
          <p className="pitch-manage-overview__where" dir="auto">
            {where}
          </p>
          <div className="pitch-manage-overview__foot">
            {approved && activeFieldCount !== null ? (
              <span className="pitch-manage-overview__fields">
                {t(activeFieldCount === 1 ? "manageRentableOne" : "manageRentableMany", {
                  count: activeFieldCount,
                })}
              </span>
            ) : (
              <span />
            )}
            {approved ? (
              <a className="pitch-manage-overview__view" href={`/pitch/${place.id}`}>
                {t("manageViewPitch")} <ChevronRightIcon size={14} />
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {approved && verifiedOwnership ? (
        <button
          type="button"
          className="pitch-manage-needs"
          data-attention={Boolean(awaiting.error || (awaiting.loaded && waiting > 0))}
          data-pitch-manage-entry="needs-action"
          onClick={() => onOpen("reservations")}
        >
          <span className="pitch-manage-row__icon">
            <TicketIcon size={20} />
          </span>
          <span className="pitch-manage-row__text">
            <strong>{t("manageNeedsAction")}</strong>
            <span role="status">
              {awaiting.error
                ? awaiting.error
                : !awaiting.loaded
                  ? t("manageLoadingReservations")
                  : waiting
                    ? t("manageAwaiting", { count: waiting })
                    : t("manageNothingWaiting")}
            </span>
          </span>
          {waiting ? (
            <span
              className="pitch-booking-management__badge"
              aria-label={t("manageAwaiting", { count: waiting })}
            >
              {waiting}
            </span>
          ) : awaiting.loaded && !awaiting.error ? (
            <CheckCircleIcon size={18} className="pitch-manage-needs__done" />
          ) : null}
        </button>
      ) : null}

      {approved ? (
        <section
          className="pitch-manage-operations"
          aria-labelledby="pitch-manage-operations-title"
        >
          <h2 id="pitch-manage-operations-title">{t("manageOperations")}</h2>
          <div className="pitch-manage-grid">
            {verifiedOwnership ? (
              <>
                <Tile
                  section="calendar"
                  icon={<CalendarIcon size={20} />}
                  title={t("manageCalendar")}
                  detail={t("manageDailySchedule")}
                  onOpen={onOpen}
                />
                <Tile
                  section="reservations"
                  icon={<TicketIcon size={20} />}
                  title={t("manageReservations")}
                  detail={t("manageBookings")}
                  onOpen={onOpen}
                />
              </>
            ) : null}
            <Tile
              section="fields"
              icon={<FootballIcon size={20} />}
              title={t("manageRentableFields")}
              detail={
                activeFieldCount === null
                  ? t("fields")
                  : t(activeFieldCount === 1 ? "manageFieldOne" : "manageFieldMany", {
                      count: activeFieldCount,
                    })
              }
              onOpen={onOpen}
            />
            <Tile
              section="pricing"
              icon={<WalletIcon size={20} />}
              title={t("managePricing")}
              detail={t("manageFieldRates")}
              onOpen={onOpen}
            />
            <Tile
              section="hours"
              icon={<ClockIcon size={20} />}
              title={t("manageOpeningHours")}
              detail={t("manageWeeklySchedules")}
              onOpen={onOpen}
            />
            <Tile
              section="setup"
              icon={<ChecklistIcon size={20} />}
              title={t("manageSetup")}
              detail={t("manageSetupProgress")}
              onOpen={onOpen}
            />
          </div>
        </section>
      ) : null}

      <section className="pitch-manage-info" aria-labelledby="pitch-manage-info-title">
        <h2 id="pitch-manage-info-title">{t("manageVenueInformation")}</h2>
        <div className="pitch-manage-info__rows">
          <Row
            section="gallery"
            icon={<ImageIcon size={20} />}
            title={t("managePitchGallery")}
            detail={t("manageVenuePhotos")}
            onOpen={onOpen}
          />
          {verifiedOwnership ? (
            <Row
              section="location"
              icon={<PinIcon size={20} />}
              title={t("manageLocation")}
              detail={t("manageAddressMap")}
              onOpen={onOpen}
            />
          ) : null}
          {approved && verifiedOwnership ? (
            <Row
              href={`/pitch/edit?placeId=${encodeURIComponent(place.id)}`}
              icon={<InfoIcon size={20} />}
              title={t("managePublicInformation")}
              detail={t("manageVenueDescription")}
              onOpen={onOpen}
            />
          ) : null}
        </div>
      </section>
    </>
  );
}
