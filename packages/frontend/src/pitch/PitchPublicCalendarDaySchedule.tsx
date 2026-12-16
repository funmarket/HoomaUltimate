import { usePitchText } from "./use-pitch-text";
import { useState } from "react";
import type {
  PitchPublicCalendarSchedule,
  PitchPublicCalendarTimedSlot,
} from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

function statusKey(slot: PitchPublicCalendarTimedSlot) {
  switch (slot.status) {
    case "AVAILABLE":
      return "available" as const;
    case "OCCUPIED":
      return "reserved" as const;
    case "BLOCKED":
      return "blocked" as const;
    case "ELAPSED":
      return "pastTime" as const;
    case "UNAVAILABLE":
      return "unavailable" as const;
    case "CLOSED":
      return "closed" as const;
  }
}

type SlotCategory = "AVAILABLE" | "RESERVED" | "UNAVAILABLE";

const CATEGORIES: readonly {
  readonly id: SlotCategory;
  readonly label: "available" | "reserved" | "unavailable";
}[] = [
  { id: "AVAILABLE", label: "available" },
  { id: "RESERVED", label: "reserved" },
  { id: "UNAVAILABLE", label: "unavailable" },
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
  const { t } = usePitchText();
  const [category, setCategory] = useState<SlotCategory>("AVAILABLE");
  if (loading) {
    return (
      <p className="muted" role="status">
        {t("loadingSchedule")}
      </p>
    );
  }
  if (!schedule) return <p className="muted">{t("noSchedule")}</p>;
  if (!schedule.slots.length) {
    return <p className="muted">{t("noScheduledTimes")}</p>;
  }
  const visibleSlots = schedule.slots.filter((slot) => slotCategory(slot) === category);
  return (
    <div
      className="pitch-public-day-schedule"
      aria-label={t("fieldSchedule", { field: schedule.resourceName })}
    >
      {schedule.timeZone ? (
        <p className="muted">{t("venueTime", { zone: schedule.timeZone })}</p>
      ) : null}
      <div className="pitch-public-day-categories" role="tablist" aria-label={t("slotCategory")}>
        {CATEGORIES.map((item) => (
          <button
            type="button"
            key={item.id}
            role="tab"
            aria-selected={category === item.id}
            onClick={() => setCategory(item.id)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      {visibleSlots.length === 0 ? (
        <p className="muted pitch-public-day-empty">
          {t(
            category === "AVAILABLE"
              ? "noAvailable"
              : category === "RESERVED"
                ? "noReserved"
                : "noUnavailable",
          )}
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
              <span>{t(statusKey(slot))}</span>
            </div>
            {slot.status === "AVAILABLE" ? (
              <div className="pitch-public-day-slot__pricing">
                <span>
                  {t("hourlyRate", {
                    amount: formatPitchHourlyRate(slot.hourlyRateMinor, slot.currency),
                    currency: slot.currency,
                  })}
                </span>
                <strong>
                  {t("slotTotal", {
                    amount: formatPitchHourlyRate(slot.slotPriceMinor, slot.currency),
                    currency: slot.currency,
                  })}
                </strong>
              </div>
            ) : null}
            {slot.status === "AVAILABLE" ? (
              <button
                type="button"
                className="pitch-public-day-slot__reserve"
                onClick={() => onReserve(slot)}
              >
                {t("scoreSpot")} →
              </button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
