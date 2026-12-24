import type { PitchOwnerCalendarDay, PitchOwnerCalendarSlot } from "@hooma/contracts/pitch";

type EventSlot = Extract<
  PitchOwnerCalendarSlot,
  { readonly status: "RESERVED" | "CONFIRMED_FREE" | "COMPLETED" | "BLOCKED" }
>;

const SETUP_GAP_LABELS = {
  COUNTRY: "venue location details",
  TIMEZONE: "venue location details",
  BASE_RATE: "field rate",
  CURRENCY: "field currency",
} as const;

function setupGapLabel(missing: readonly string[] | undefined): string {
  const labels = (missing ?? []).flatMap((item) =>
    item in SETUP_GAP_LABELS ? [SETUP_GAP_LABELS[item as keyof typeof SETUP_GAP_LABELS]] : [],
  );
  const unique = [...new Set(labels)];
  return unique.length ? `: ${unique.join(", ")}` : "";
}

/** The owner-facing explanation of why a field cannot take online bookings, from the contract. */
export function pitchOwnerUnavailableNotice(
  unavailableReason: PitchOwnerCalendarDay["unavailableReason"],
  setupMissing: PitchOwnerCalendarDay["setupMissing"],
): string | null {
  switch (unavailableReason) {
    case null:
      return null;
    case "RESOURCE_ARCHIVED":
      return "This field is archived and cannot accept new bookings.";
    case "PITCH_NOT_APPROVED":
      return "This Pitch is not currently approved for bookings.";
    case "SETUP_INCOMPLETE":
      return `Booking setup is incomplete for online bookings${setupGapLabel(setupMissing)}.`;
  }
}

/**
 * Reads an owner day exactly as the contract reports it. `CLOSED` is the contract's marker for
 * a field with no weekly schedule; an empty slot list means a schedule exists but this date has
 * no opening hours, reservations or blocks.
 */
export function summarizePitchOwnerDay(day: PitchOwnerCalendarDay) {
  const count = (...statuses: string[]) =>
    day.slots.filter((slot) => statuses.includes(slot.status)).length;
  return {
    noSchedule: day.slots.some((slot) => slot.status === "CLOSED"),
    empty: day.slots.length === 0,
    // Hours exist but cannot be interpreted until booking setup (e.g. the venue time zone) is done.
    hoursHidden: day.slots.length === 0 && day.unavailableReason === "SETUP_INCOMPLETE",
    available: count("AVAILABLE"),
    unavailable: count("UNAVAILABLE"),
    elapsed: count("ELAPSED"),
    events: day.slots.filter(
      (slot): slot is EventSlot =>
        slot.status === "RESERVED" ||
        slot.status === "CONFIRMED_FREE" ||
        slot.status === "COMPLETED" ||
        slot.status === "BLOCKED",
    ),
  };
}
