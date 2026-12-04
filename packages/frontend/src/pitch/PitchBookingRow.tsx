import type { PitchBookingReadItem, PitchOwnerCalendarSlot } from "@hooma/contracts/pitch";
import { formatPitchCalendarTime } from "./pitch-calendar-time";
import { formatPitchHourlyRate } from "./pricing";
import { PitchPaymentReceiptAction } from "./PitchPaymentReceiptAction";

type Props = {
  readonly slot: PitchOwnerCalendarSlot;
  readonly timeZone: string | null;
  readonly expanded: boolean;
  readonly booking: PitchBookingReadItem | null;
  readonly onToggle: (slot: PitchOwnerCalendarSlot) => void;
  readonly allowBlockActions: boolean;
  readonly onBlockTime: (
    slot: Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>,
  ) => void;
  readonly onCancelBlock: (blockId: string) => void;
  readonly mutatingBlockId: string | null;
  readonly onPaymentConfirmed: () => void;
};

function label(slot: PitchOwnerCalendarSlot) {
  switch (slot.status) {
    case "AVAILABLE":
      return "Available";
    case "ELAPSED":
      return "Elapsed";
    case "UNAVAILABLE":
      return "Unavailable · pricing or setup required";
    case "RESERVED":
      return slot.paymentStatus === "PAID" ? "Reserved · paid" : "Reserved · unpaid";
    case "CONFIRMED_FREE":
      return "Confirmed · free";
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
  allowBlockActions,
  onBlockTime,
  onCancelBlock,
  mutatingBlockId,
  onPaymentConfirmed,
}: Props) {
  const expandable = "bookingId" in slot;
  const slotClass =
    slot.status === "RESERVED"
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
        className={`pitch-owner-calendar__status status-${slot.status.toLowerCase()}${slot.status === "RESERVED" ? ` status-${slot.paymentStatus.toLowerCase()}` : ""}`}
      >
        {label(slot)}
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
          aria-label={`${label(slot)}, ${"startsAt" in slot ? formatPitchCalendarTime(slot.startsAt, timeZone) : ""}. ${expanded ? "Hide" : "Show"} reservation details`}
          onClick={() => onToggle(slot)}
        >
          {content}
        </button>
      ) : (
        <div className={`pitch-owner-calendar__slot pitch-owner-calendar__slot--${slotClass}`}>
          {content}
        </div>
      )}
      {allowBlockActions && slot.status === "AVAILABLE" ? (
        <button
          className="pitch-owner-calendar__slot-action"
          type="button"
          disabled={mutatingBlockId !== null}
          onClick={() => onBlockTime(slot)}
        >
          Block time
        </button>
      ) : allowBlockActions && slot.status === "BLOCKED" ? (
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
              <span className={`status-${booking.paymentStatus.toLowerCase()}`}>
                {booking.paymentStatus === "PAID"
                  ? "Confirmed · paid"
                  : booking.paymentStatus === "UNPAID"
                    ? "Reserved · unpaid"
                    : "No payment required"}
              </span>
              <span className="muted">
                {booking.status === "COMPLETED"
                  ? "Completed"
                  : slot.status === "CONFIRMED_FREE"
                    ? "Confirmed free booking"
                    : "Reserved"}
              </span>
              <a href={`/pitch/bookings/${encodeURIComponent(booking.id)}`}>
                Open full booking card
              </a>
              <PitchPaymentReceiptAction booking={booking} onConfirmed={onPaymentConfirmed} />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
