import { useState } from "react";
import type {
  PitchPublicCalendarSchedule,
  PitchPublicCalendarTimedSlot,
} from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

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

type SlotCategory = "AVAILABLE" | "RESERVED" | "UNAVAILABLE";

const CATEGORIES: readonly { readonly id: SlotCategory; readonly label: string }[] = [
  { id: "AVAILABLE", label: "Available" },
  { id: "RESERVED", label: "Reserved" },
  { id: "UNAVAILABLE", label: "Unavailable" },
];

/**
 * The public projection exposes one taken-slot status (OCCUPIED); paid/unpaid is private.
 * Reserved = OCCUPIED; Unavailable = every slot that is neither bookable nor occupied
 * (past, closed, blocked, unavailable) and is never presented as a booking.
 */
function slotCategory(slot: PitchPublicCalendarTimedSlot): SlotCategory {
  if (slot.status === "AVAILABLE") return "AVAILABLE";
  return slot.status === "OCCUPIED" ? "RESERVED" : "UNAVAILABLE";
}

export function PitchPublicCalendarDaySchedule({
  schedule,
  loading,
  onReserve,
}: {
  readonly schedule: PitchPublicCalendarSchedule | null;
  readonly loading: boolean;
  readonly onReserve: (
    slot: Extract<PitchPublicCalendarTimedSlot, { readonly status: "AVAILABLE" }>,
  ) => void;
}) {
  const [category, setCategory] = useState<SlotCategory>("AVAILABLE");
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
  const visibleSlots = schedule.slots.filter((slot) => slotCategory(slot) === category);
  return (
    <div className="pitch-public-day-schedule" aria-label={`${schedule.resourceName} schedule`}>
      {schedule.timeZone ? (
        <p className="muted">Times shown in venue time · {schedule.timeZone}</p>
      ) : null}
      <div className="pitch-public-day-categories" role="tablist" aria-label="Time slot category">
        {CATEGORIES.map((item) => (
          <button
            type="button"
            key={item.id}
            role="tab"
            aria-selected={category === item.id}
            onClick={() => setCategory(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {visibleSlots.length === 0 ? (
        <p className="muted pitch-public-day-empty">
          No {CATEGORIES.find((item) => item.id === category)?.label.toLowerCase()} times for this
          date.
        </p>
      ) : null}
      {visibleSlots.map((slot, index) => {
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
              <button
                type="button"
                className="pitch-public-day-slot__reserve"
                onClick={() => onReserve(slot)}
              >
                SCORE UR SPOT →
              </button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
