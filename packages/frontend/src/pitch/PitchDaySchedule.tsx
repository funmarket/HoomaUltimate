import type {
  PitchBookingReadItem,
  PitchOwnerCalendarDay,
  PitchOwnerCalendarSlot,
} from "@hooma/contracts/pitch";
import { pitchCalendarDateLabel } from "./pitch-calendar-time";
import { PitchBookingRow } from "./PitchBookingRow";

type AvailableSlot = Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>;

type Props = {
  readonly date: string;
  readonly data: PitchOwnerCalendarDay | null;
  readonly loading: boolean;
  readonly expandedBookingId: string | null;
  readonly booking: PitchBookingReadItem | null;
  readonly onToggleBooking: (slot: PitchOwnerCalendarSlot) => void;
  readonly mutatingBlockId: string | null;
  readonly allowBlockActions: boolean;
  readonly onBlockTime: (slot: AvailableSlot) => void;
  readonly onCancelBlock: (blockId: string) => void;
  readonly onPaymentConfirmed: () => void;
};

export function PitchDaySchedule({
  date,
  data,
  loading,
  expandedBookingId,
  booking,
  onToggleBooking,
  mutatingBlockId,
  allowBlockActions,
  onBlockTime,
  onCancelBlock,
  onPaymentConfirmed,
}: Props) {
  const closedOnly = data && data.slots.every((slot) => slot.status === "CLOSED");
  return (
    <section className="pitch-owner-calendar__day" aria-labelledby="pitch-owner-calendar-day-title">
      <div className="pitch-owner-calendar__day-heading">
        <div>
          <p className="eyebrow">SELECTED DAY</p>
          <h4 id="pitch-owner-calendar-day-title">{pitchCalendarDateLabel(date)}</h4>
        </div>
        {closedOnly ? <span className="muted">Closed · no opening hours</span> : null}
      </div>
      {loading ? <p role="status">Loading day schedule…</p> : null}
      {!loading && data?.slots.length === 0 ? (
        <p className="muted">No opening hours, reservations, or blocks on this date.</p>
      ) : null}
      <div className="pitch-owner-calendar__slots">
        {data?.slots.map((slot, index) => (
          <PitchBookingRow
            key={
              "bookingId" in slot
                ? `booking-${slot.bookingId}`
                : "blockId" in slot
                  ? `block-${slot.blockId}`
                  : "startsAt" in slot
                    ? `available-${slot.startsAt}`
                    : `closed-${index}`
            }
            slot={slot}
            timeZone={data.timeZone}
            expanded={"bookingId" in slot && expandedBookingId === slot.bookingId}
            booking={"bookingId" in slot && expandedBookingId === slot.bookingId ? booking : null}
            onToggle={onToggleBooking}
            allowBlockActions={allowBlockActions}
            onBlockTime={onBlockTime}
            onCancelBlock={onCancelBlock}
            mutatingBlockId={mutatingBlockId}
            onPaymentConfirmed={onPaymentConfirmed}
          />
        ))}
      </div>
    </section>
  );
}
