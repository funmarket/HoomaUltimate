import { useId, useState } from "react";
import type { PitchPublicCalendarSchedule } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";
import { pitchCalendarBookingPath } from "./pitch-calendar-booking-path";

export function PitchPublicCalendarDaySchedule({
  placeId,
  schedule,
  loading,
}: {
  readonly placeId: string;
  readonly schedule: PitchPublicCalendarSchedule | null;
  readonly loading: boolean;
}) {
  const priceId = useId();
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  if (loading) {
    return (
      <p className="muted" role="status">
        Loading the field schedule…
      </p>
    );
  }
  if (!schedule) return <p className="muted">No field schedule is available for this date.</p>;
  const available = schedule.slots.filter((slot) => slot.status === "AVAILABLE");
  const selected = available.find((slot) => slot.startsAt === selectedStart);
  const closed = schedule.slots.some((slot) => slot.status === "CLOSED");
  const full =
    schedule.slots.length > 0 && schedule.slots.every((slot) => slot.status === "OCCUPIED");
  return (
    <div className="pitch-public-day-schedule" aria-label={`${schedule.resourceName} schedule`}>
      {schedule.timeZone ? (
        <p className="muted">Times shown in venue time · {schedule.timeZone}</p>
      ) : null}
      {available.length === 0 ? (
        <>
          <p className="muted">No times available for this day.</p>
          {closed ? <p className="muted">This field is closed on this date.</p> : null}
          {full ? <p className="muted">All times are reserved.</p> : null}
        </>
      ) : (
        <>
          {available.map((slot, index) => {
            const label = `${slot.localStart}–${slot.localEnd}`;
            return (
              <button
                type="button"
                aria-label={`Select ${label}`}
                aria-describedby={`${priceId}-${index}`}
                aria-pressed={selected?.startsAt === slot.startsAt}
                className="pitch-public-day-slot pitch-public-day-slot--available"
                key={slot.startsAt}
                onClick={() => setSelectedStart(slot.startsAt)}
              >
                <span className="pitch-public-day-slot__heading">
                  <strong>{label}</strong>
                  <span>Available</span>
                </span>
                <span className="pitch-public-day-slot__pricing" id={`${priceId}-${index}`}>
                  <span>
                    Hourly rate: {formatPitchHourlyRate(slot.hourlyRateMinor, slot.currency)}{" "}
                    {slot.currency} / hour
                  </span>
                  <strong>
                    Slot total: {formatPitchHourlyRate(slot.slotPriceMinor, slot.currency)}{" "}
                    {slot.currency}
                  </strong>
                </span>
              </button>
            );
          })}
          {selected ? (
            <a
              className="hooma-outline-control hooma-outline-control--primary pitch-public-day-slot__continue"
              href={pitchCalendarBookingPath(placeId, schedule.date, schedule.resourceId, selected)}
            >
              Continue to reserve
            </a>
          ) : (
            <button
              className="hooma-outline-control pitch-public-day-slot__continue"
              type="button"
              disabled
            >
              Continue to reserve
            </button>
          )}
        </>
      )}
    </div>
  );
}
