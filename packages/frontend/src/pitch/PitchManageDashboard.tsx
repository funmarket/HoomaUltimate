import type { ReactNode } from "react";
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
import type { PitchBookingQueue } from "./usePitchBookingQueue";

type Props = {
  readonly management: PitchManagementState;
  /** Active rentable fields; null while the shared field list is loading. */
  readonly activeFieldCount: number | null;
  readonly queue: PitchBookingQueue;
  readonly onOpen: (section: PitchManageSection) => void;
};

function statusLabel(management: PitchManagementState): string {
  if (management.approvedPitch) return "Currently public";
  if (management.pendingApplication) return "Pending review";
  return "Not public";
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
export function PitchManageDashboard({ management, activeFieldCount, queue, onOpen }: Props) {
  const { place, verifiedOwnership } = management;
  const approved = Boolean(management.approvedPitch);
  const cover = place.images[0]?.imageUrl ?? place.imageUrl;
  const where = [place.houma, place.city].filter(Boolean).join(", ") || place.address;
  const waiting = queue.pending.length;
  // A count from an incomplete read is a lower bound and is shown as one.
  const waitingLabel = `${waiting}${queue.complete ? "" : "+"}`;

  return (
    <>
      <section className="pitch-manage-overview" aria-label="Venue overview">
        <div className="pitch-manage-overview__media">
          {cover ? (
            <img src={cover} alt="" />
          ) : (
            <div className="pitch-manage-overview__empty">
              <img src="/brand/hooma-wordmark.webp" alt="" />
              <span>Pitch photo unavailable</span>
            </div>
          )}
        </div>
        <div className="pitch-manage-overview__body">
          <p className="pitch-manage-overview__status">{statusLabel(management)}</p>
          <h2 dir="auto">{place.name}</h2>
          <p className="pitch-manage-overview__where" dir="auto">
            {where}
          </p>
          <div className="pitch-manage-overview__foot">
            {approved && activeFieldCount !== null ? (
              <span className="pitch-manage-overview__fields">
                {activeFieldCount} rentable {activeFieldCount === 1 ? "field" : "fields"}
              </span>
            ) : (
              <span />
            )}
            {approved ? (
              <a className="pitch-manage-overview__view" href={`/pitch/${place.id}`}>
                View Pitch <ChevronRightIcon size={14} />
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {approved && verifiedOwnership ? (
        <button
          type="button"
          className="pitch-manage-needs"
          data-pitch-manage-entry="needs-action"
          onClick={() => onOpen("reservations")}
        >
          <span className="pitch-manage-row__icon">
            <TicketIcon size={20} />
          </span>
          <span className="pitch-manage-row__text">
            <strong>Needs action</strong>
            <span role="status">
              {queue.error
                ? queue.error
                : !queue.loaded
                  ? "Loading reservations…"
                  : waiting
                    ? `${waitingLabel} awaiting confirmation`
                    : queue.complete
                      ? "Nothing is waiting for confirmation"
                      : "None waiting in the latest 500 reservations"}
            </span>
          </span>
          {waiting ? (
            <span
              className="pitch-booking-management__badge"
              aria-label={`${waitingLabel} awaiting confirmation`}
            >
              {waitingLabel}
            </span>
          ) : queue.loaded && queue.complete && !queue.error ? (
            <CheckCircleIcon size={18} className="pitch-manage-needs__done" />
          ) : null}
        </button>
      ) : null}

      {approved ? (
        <div className="pitch-manage-grid">
          {verifiedOwnership ? (
            <>
              <Tile
                section="calendar"
                icon={<CalendarIcon size={20} />}
                title="Calendar"
                detail="Daily schedule"
                onOpen={onOpen}
              />
              <Tile
                section="reservations"
                icon={<TicketIcon size={20} />}
                title="Reservations"
                detail="Manage bookings"
                onOpen={onOpen}
              />
            </>
          ) : null}
          <Tile
            section="fields"
            icon={<FootballIcon size={20} />}
            title="Rentable fields"
            detail={
              activeFieldCount === null
                ? "Fields"
                : `${activeFieldCount} ${activeFieldCount === 1 ? "field" : "fields"}`
            }
            onOpen={onOpen}
          />
          <Tile
            section="pricing"
            icon={<WalletIcon size={20} />}
            title="Pricing"
            detail="Field rates"
            onOpen={onOpen}
          />
          <Tile
            section="hours"
            icon={<ClockIcon size={20} />}
            title="Opening hours"
            detail="Weekly schedules"
            onOpen={onOpen}
          />
          <Tile
            section="setup"
            icon={<ChecklistIcon size={20} />}
            title="Setup checklist"
            detail="Setup progress"
            onOpen={onOpen}
          />
        </div>
      ) : null}

      <section className="pitch-manage-info" aria-labelledby="pitch-manage-info-title">
        <h3 id="pitch-manage-info-title">Venue information</h3>
        <Row
          section="gallery"
          icon={<ImageIcon size={20} />}
          title="Pitch gallery"
          detail="Manage venue photos"
          onOpen={onOpen}
        />
        {verifiedOwnership ? (
          <Row
            section="location"
            icon={<PinIcon size={20} />}
            title="Location"
            detail="Address and map position"
            onOpen={onOpen}
          />
        ) : null}
        {approved && verifiedOwnership ? (
          <Row
            href={`/pitch/edit?placeId=${encodeURIComponent(place.id)}`}
            icon={<InfoIcon size={20} />}
            title="Public information"
            detail="Venue description"
            onOpen={onOpen}
          />
        ) : null}
      </section>
    </>
  );
}
