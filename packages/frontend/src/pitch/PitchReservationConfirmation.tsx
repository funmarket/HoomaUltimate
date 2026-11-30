import type { PitchAvailableSlot, PitchRentalQuote } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

export function PitchReservationConfirmation({
  slot,
  quote,
  onConfirm,
  onCancel,
  confirming,
}: {
  readonly slot: PitchAvailableSlot;
  readonly quote: PitchRentalQuote;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly confirming: boolean;
}) {
  const free = quote.amountMinor === 0;
  return (
    <section
      className="panel pitch-reservation-confirmation"
      aria-labelledby="pitch-reservation-heading"
    >
      <div>
        <p className="pitch-availability-card__eyebrow">SERVER QUOTE</p>
        <h2 id="pitch-reservation-heading">Confirm this field reservation</h2>
        <p>
          {slot.place.name} · {slot.resourceName} · {slot.localStart}–{slot.localEnd} (
          {quote.timeZone})
        </p>
        <p>
          Total for {quote.durationMinutes} minutes:{" "}
          {formatPitchHourlyRate(quote.amountMinor, quote.currency)} {quote.currency}
        </p>
      </div>
      <div className="pitch-reservation-confirmation__actions">
        {free ? (
          <button type="button" onClick={onConfirm} disabled={confirming}>
            {confirming ? "Confirming…" : "Confirm free reservation"}
          </button>
        ) : (
          <p role="status">
            Paid reservations are not available yet. Contact the venue for this time.
          </p>
        )}
        <a href={`/pitch/${encodeURIComponent(slot.place.id)}`}>View venue details</a>
        <button className="pitch-reservation-confirmation__cancel" type="button" onClick={onCancel}>
          Choose another time
        </button>
      </div>
    </section>
  );
}
