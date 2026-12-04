import { useId, useState } from "react";
import type { PitchPublicAvailabilityDay } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";
import { pitchCalendarBookingPath } from "./pitch-calendar-booking-path";

export function PitchPublicCalendarDaySchedule({
  placeId,
  day,
  resourceId,
  resourceName,
  timeZone,
}: {
  readonly placeId: string;
  readonly day: PitchPublicAvailabilityDay | undefined;
  readonly resourceId: string;
  readonly resourceName: string;
  readonly timeZone: string | null;
}) {
  const priceId = useId();
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  if (!day) return <p className="muted">No field schedule is available for this date.</p>;
  const available = day.slots;
  const selected = available.find((slot) => slot.startsAt === selectedStart);
  return (
    <div className="pitch-public-day-schedule" aria-label={`${resourceName} schedule`}>
      {available.length === 0 ? (
        <p className="muted">No available times. Try later dates.</p>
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
                  className="hooma-outline-control pitch-public-day-slot"
                  key={slot.startsAt}
                  onClick={() => setSelectedStart(slot.startsAt)}
                >
                  <span className="pitch-public-day-slot__heading">
                    <strong>{label}</strong>
                    <span className="pitch-slot-available" aria-hidden="true" />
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
              {selected ? (
                <strong>
                  {formatPitchHourlyRate(selected.slotPriceMinor, selected.currency)}{" "}
                  {selected.currency}
                </strong>
              ) : null}
            </div>
            {selected && timeZone ? (
              <a
                className="hooma-outline-control hooma-outline-control--primary pitch-booking-step__primary"
                href={pitchCalendarBookingPath(placeId, day.date, resourceId, selected, timeZone)}
              >
                Next step
              </a>
            ) : (
              <button
                className="hooma-outline-control pitch-booking-step__primary"
                type="button"
                disabled
              >
                Next step
              </button>
            )}
          </div>
        </>
      )}
      {timeZone ? <small className="muted">Times shown in venue time · {timeZone}</small> : null}
    </div>
  );
}
