import type { ReactNode } from "react";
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
  readonly onBlockTime: (slot: AvailableSlot) => void;
  readonly onCancelBlock: (blockId: string) => void;
  readonly onPaymentConfirmed: () => void;
  readonly actions?: ReactNode;
};

export function PitchDaySchedule({
  date,
  data,
  loading,
  expandedBookingId,
  booking,
  onToggleBooking,
  mutatingBlockId,
  onBlockTime,
  onCancelBlock,
  onPaymentConfirmed,
  actions,
}: Props) {
  const closedOnly =
    data && data.slots.length > 0 && data.slots.every((slot) => slot.status === "CLOSED");
  return (
    <section
      className="pitch-owner-calendar__selected"
      aria-labelledby="pitch-owner-calendar-day-title"
    >
      <h3 id="pitch-owner-calendar-day-title" className="pitch-note">
        {pitchCalendarDateLabel(date)}
        {closedOnly ? " · Closed · no opening hours" : ""}
      </h3>
      {actions}
      {loading ? <p role="status">Loading day schedule…</p> : null}
      {!loading && data?.slots.length === 0 ? (
        <p className="pitch-note">No opening hours, reservations, or blocks on this date.</p>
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
