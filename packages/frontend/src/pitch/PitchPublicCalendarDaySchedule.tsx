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
  return (
    <div className="pitch-public-day-schedule" aria-label={`${schedule.resourceName} schedule`}>
      {schedule.timeZone ? (
        <p className="muted">Times shown in venue time · {schedule.timeZone}</p>
      ) : null}
      {available.length === 0 ? (
        <>
          <p className="muted">No available times. Try later dates.</p>
        </>
      ) : (
        <>
          <div className="pitch-public-day-slots">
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
                    <span className="pitch-slot-available" aria-label="Available" />
                  </span>
                  <span className="pitch-public-day-slot__pricing" id={`${priceId}-${index}`}>
                    <strong>
                      {formatPitchHourlyRate(slot.slotPriceMinor, slot.currency)} {slot.currency}
                    </strong>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="pitch-rental-continuation">
            <div className="pitch-rental-selection">
              <span>{selected ? "1 slot selected" : "Select a time"}</span>
              <strong>
                {selected
                  ? `${formatPitchHourlyRate(selected.slotPriceMinor, selected.currency)} ${selected.currency}`
                  : "—"}
              </strong>
            </div>
            {selected ? (
              <a
                className="hooma-outline-control hooma-outline-control--primary pitch-public-day-slot__continue"
                href={pitchCalendarBookingPath(
                  placeId,
                  schedule.date,
                  schedule.resourceId,
                  selected,
                )}
              >
                Next step
              </a>
            ) : (
              <button
                className="hooma-outline-control pitch-public-day-slot__continue"
                type="button"
                disabled
              >
                Next step
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
