import type { PitchAvailableSlot } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

function locationLabel(slot: PitchAvailableSlot): string {
  return [slot.place.houma, slot.place.city].filter(Boolean).join(" · ") || slot.place.address;
}

export function PitchAvailabilityResults({
  slots,
  bookingIntent,
  onBook,
  bookingHref,
  emptyMessage = "Try another date, time range, or location.",
  pending,
}: {
  readonly slots: readonly PitchAvailableSlot[];
  readonly bookingIntent?: { readonly resourceId: string; readonly startsAt: string } | null;
  readonly onBook?: (slot: PitchAvailableSlot) => void;
  readonly bookingHref?: (slot: PitchAvailableSlot) => string;
  readonly emptyMessage?: string;
  readonly pending?: string | null;
}) {
  if (!slots.length) {
    return (
      <div className="panel pitch-availability-empty">
        <h2>No available fields found</h2>
        <p>{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="pitch-availability-list" aria-label="Available pitch slots">
      {slots.map((slot) => {
        const key = `${slot.resourceId}:${slot.startsAt}`;
        const hasBookingIntent =
          bookingIntent?.resourceId === slot.resourceId && bookingIntent.startsAt === slot.startsAt;
        return (
          <article className="panel pitch-availability-card" key={key}>
            <div>
              <p className="pitch-availability-card__eyebrow">AVAILABLE FIELD</p>
              <h2>{slot.place.name}</h2>
              <p>
                {slot.resourceName} · {locationLabel(slot)}
              </p>
              <p>
                {slot.localStart}–{slot.localEnd} ({slot.timeZone}) ·{" "}
                {slot.format.replaceAll("_", " ")}
              </p>
            </div>
            <div className="pitch-availability-card__action">
              <strong>
                {formatPitchHourlyRate(slot.hourlyRateMinor, slot.currency)} {slot.currency} / hour
              </strong>
              {onBook ? (
                <button type="button" onClick={() => onBook(slot)} disabled={pending === key}>
                  {pending === key
                    ? "Checking…"
                    : hasBookingIntent
                      ? "Continue booking"
                      : "Reserve this time"}
                </button>
              ) : bookingHref ? (
                <a className="pitch-availability-card__book-link" href={bookingHref(slot)}>
                  Reserve this time
                </a>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
