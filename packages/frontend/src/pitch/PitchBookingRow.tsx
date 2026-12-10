import type { PitchBookingReadItem, PitchOwnerCalendarSlot } from "@hooma/contracts/pitch";
import { formatPitchCalendarTime } from "./pitch-calendar-time";
import { formatPitchHourlyRate } from "./pricing";
import { pitchBookingStateClass, pitchBookingStatusLabel } from "./pitch-booking-labels";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";
import { PitchBookingActions } from "./PitchBookingActions";
import { PitchYellowCardNotice } from "./PitchYellowCard";

type Props = {
  readonly slot: PitchOwnerCalendarSlot;
  readonly timeZone: string | null;
  readonly expanded: boolean;
  readonly booking: PitchBookingReadItem | null;
  readonly onToggle: (slot: PitchOwnerCalendarSlot) => void;
  readonly onBlockTime: (
    slot: Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>,
  ) => void;
  readonly onCancelBlock: (blockId: string) => void;
  readonly mutatingBlockId: string | null;
  readonly onPaymentConfirmed: () => void;
};

export function pitchSlotLabel(slot: PitchOwnerCalendarSlot) {
  switch (slot.status) {
    case "AVAILABLE":
      return "Available";
    case "ELAPSED":
      return "Elapsed";
    case "UNAVAILABLE":
      return "Unavailable · pricing or setup required";
    case "RESERVED":
      if (slot.awaitingConfirmation) return "Reserved · awaiting confirmation";
      return slot.paymentStatus === "PAID" ? "Confirmed · paid" : "Confirmed · unpaid";
    case "CONFIRMED_FREE":
      return slot.awaitingConfirmation ? "Reserved · awaiting confirmation" : "Confirmed · free";
    case "COMPLETED":
      return "Completed booking";
    case "BLOCKED":
      return slot.reason
        ? `Blocked · ${slot.reason.replaceAll("_", " ").toLowerCase()}`
        : "Blocked";
    case "CLOSED":
      return "Closed · no opening hours";
  }
}

function price(booking: PitchBookingReadItem) {
  return `${formatPitchHourlyRate(booking.quotedPriceMinor, booking.quotedCurrency)} ${booking.quotedCurrency}`;
}

export function PitchBookingRow({
  slot,
  timeZone,
  expanded,
  booking,
  onToggle,
  onBlockTime,
  onCancelBlock,
  mutatingBlockId,
  onPaymentConfirmed,
}: Props) {
  const expandable = "bookingId" in slot;
  const awaiting =
    (slot.status === "RESERVED" || slot.status === "CONFIRMED_FREE") && slot.awaitingConfirmation;
  const slotClass = awaiting
    ? `${slot.status.toLowerCase()}-pending`
    : slot.status === "RESERVED"
      ? `reserved-${slot.paymentStatus.toLowerCase()}`
      : slot.status.toLowerCase();
  const content = (
    <>
      <span className="pitch-owner-calendar__slot-time">
        {"startsAt" in slot
          ? `${formatPitchCalendarTime(slot.startsAt, timeZone)}–${formatPitchCalendarTime(slot.endsAt, timeZone)}`
          : ""}
      </span>
      <span
        className={`pitch-owner-calendar__status status-${slot.status.toLowerCase()}${awaiting ? " status-pending" : slot.status === "RESERVED" ? ` status-${slot.paymentStatus.toLowerCase()}` : ""}`}
      >
        {pitchSlotLabel(slot)}
      </span>
      {slot.status === "RESERVED" || slot.status === "COMPLETED" ? (
        <span className="pitch-owner-calendar__price">
          {formatPitchHourlyRate(slot.amountMinor, slot.currency)} {slot.currency}
        </span>
      ) : null}
      {slot.status === "AVAILABLE" ? (
        <span className="pitch-owner-calendar__price">
          <strong>
            {formatPitchHourlyRate(slot.hourlyRateMinor, slot.currency)} {slot.currency} / hour
          </strong>
          <small>
            Slot total: {formatPitchHourlyRate(slot.slotPriceMinor, slot.currency)} {slot.currency}
          </small>
        </span>
      ) : null}
    </>
  );
  return (
    <div className="pitch-owner-calendar__slot-wrap">
      {expandable ? (
        <button
          type="button"
          className={`pitch-owner-calendar__slot pitch-owner-calendar__slot--booking pitch-owner-calendar__slot--${slotClass}`}
          aria-expanded={expanded}
          aria-label={`${pitchSlotLabel(slot)}, ${"startsAt" in slot ? formatPitchCalendarTime(slot.startsAt, timeZone) : ""}. ${expanded ? "Hide" : "Show"} reservation details`}
          onClick={() => onToggle(slot)}
        >
          {content}
        </button>
      ) : (
        <div className={`pitch-owner-calendar__slot pitch-owner-calendar__slot--${slotClass}`}>
          {content}
        </div>
      )}
      {slot.status === "AVAILABLE" ? (
        <button
          className="pitch-owner-calendar__slot-action"
          type="button"
          disabled={mutatingBlockId !== null}
          onClick={() => onBlockTime(slot)}
        >
          Block time
        </button>
      ) : slot.status === "BLOCKED" ? (
        <button
          className="pitch-owner-calendar__slot-action"
          type="button"
          disabled={mutatingBlockId !== null}
          onClick={() => onCancelBlock(slot.blockId)}
        >
          {mutatingBlockId === slot.blockId ? "Removing block…" : "Remove block"}
        </button>
      ) : null}
      {expanded ? (
        <div className="pitch-owner-calendar__booking-card">
          {!booking ? (
            <p role="status">Loading reservation details…</p>
          ) : (
            <>
              <strong>
                {booking.place.name} · {booking.resource.name}
              </strong>
              {booking.viewerRole === "OWNER" && booking.customer ? (
                <div className="pitch-owner-calendar__customer">
                  {booking.customer.photoUrl ? (
                    <img src={booking.customer.photoUrl} alt="" />
                  ) : null}
                  <span>
                    {booking.customer.displayName ?? booking.customer.username ?? "Customer"}
                    {booking.customer.username ? <small>@{booking.customer.username}</small> : null}
                  </span>
                </div>
              ) : null}
              <span>
                {price(booking)} · {booking.durationMinutes} minutes
              </span>
              {booking.paymentMethod ? (
                <span>Payment by {booking.paymentMethod === "CASH" ? "Cash" : "phone"}</span>
              ) : null}
              <span className={`status-${pitchBookingStateClass(booking)}`}>
                {pitchBookingStatusLabel(booking)}
              </span>
              <a href={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>
                Open full booking card
              </a>
              {booking.viewerRole === "OWNER" && booking.customerNoShowWarning ? (
                <PitchYellowCardNotice
                  expiresAt={booking.customerNoShowWarning.expiresAt}
                  audience="OWNER"
                />
              ) : null}
              <PitchBookingActions booking={booking} onChanged={onPaymentConfirmed} />
              <PitchPaymentReceiptAction booking={booking} onConfirmed={onPaymentConfirmed} />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
