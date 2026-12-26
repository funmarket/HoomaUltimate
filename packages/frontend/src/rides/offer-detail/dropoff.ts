import type { RideParticipation } from "@hooma/contracts/rides";

/** The drop-off agreed at booking. A seat booked before drop-offs were recorded has none to show. */
export function agreedDropoffText(participation: RideParticipation): string {
  return participation.dropoff
    ? `Drop-off: ${participation.dropoff.label}`
    : "Drop-off: not recorded";
}
