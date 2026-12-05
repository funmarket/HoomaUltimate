import type {
  PitchPublicCalendarSchedule,
  PitchPublicCalendarTimedSlot,
} from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";
import { pitchCalendarBookingPath } from "./pitch-calendar-booking-path";

function statusLabel(slot: PitchPublicCalendarTimedSlot): string {
  switch (slot.status) {
    case "AVAILABLE":
      return "Available";
    case "OCCUPIED":
      return "Reserved";
    case "BLOCKED":
      return "Blocked";
    case "ELAPSED":
      return "Past time";
    case "UNAVAILABLE":
      return "Unavailable";
    case "CLOSED":
      return "Closed";
  }
}

export function PitchPublicCalendarDaySchedule({
  placeId,
  schedule,
  loading,
}: {
  readonly placeId: string;
  readonly schedule: PitchPublicCalendarSchedule | null;
  readonly loading: boolean;
}) {
  if (loading) {
    return (
      <p className="muted" role="status">
        Loading the field schedule…
      </p>
    );
  }
  if (!schedule) return <p className="muted">No field schedule is available for this date.</p>;
  if (!schedule.slots.length) {
    return <p className="muted">No scheduled times for this field on this date.</p>;
  }
  return (
    <div className="pitch-public-day-schedule" aria-label={`${schedule.resourceName} schedule`}>
      {schedule.timeZone ? (
        <p className="muted">Times shown in venue time · {schedule.timeZone}</p>
      ) : null}
      {schedule.slots.map((slot, index) => {
        const hasTime = "localStart" in slot;
        const key =
          "startsAt" in slot ? `${slot.startsAt}:${slot.status}` : `${slot.status}:${index}`;
        return (
          <article
            className={`pitch-public-day-slot pitch-public-day-slot--${slot.status.toLowerCase()}`}
            key={key}
          >
            <div className="pitch-public-day-slot__heading">
              <strong>{hasTime ? `${slot.localStart}–${slot.localEnd}` : ""}</strong>
              <span>{statusLabel(slot)}</span>
            </div>
            {slot.status === "AVAILABLE" ? (
              <div className="pitch-public-day-slot__pricing">
                <span>
                  Hourly rate: {formatPitchHourlyRate(slot.hourlyRateMinor, slot.currency)}{" "}
                  {slot.currency} / hour
                </span>
                <strong>
                  Slot total: {formatPitchHourlyRate(slot.slotPriceMinor, slot.currency)}{" "}
                  {slot.currency}
                </strong>
              </div>
            ) : null}
            {slot.status === "AVAILABLE" ? (
              <a
                className="pitch-public-day-slot__reserve"
                href={pitchCalendarBookingPath(placeId, schedule.date, schedule.resourceId, slot)}
              >
                Reserve this time
              </a>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
