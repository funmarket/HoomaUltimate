import { usePitchText } from "./use-pitch-text";
import type { PitchAvailableSlot } from "@hooma/contracts/pitch";
import { pitchReservationTimeLabel } from "./pitch-booking-labels";
import { formatPitchHourlyRate } from "./pricing";

function locationLabel(slot: PitchAvailableSlot): string {
  return [slot.place.houma, slot.place.city].filter(Boolean).join(" · ") || slot.place.address;
}

export function PitchAvailabilityResults({
  slots,
  bookingIntent,
  onBook,
  emptyMessage,
  pending,
}: {
  readonly slots: readonly PitchAvailableSlot[];
  readonly bookingIntent?: { readonly resourceId: string; readonly startsAt: string } | null;
  readonly onBook?: (slot: PitchAvailableSlot) => void;
  readonly emptyMessage?: string;
  readonly pending?: string | null;
}) {
  const { t, language } = usePitchText();
  if (!slots.length) {
    return (
      <div className="panel pitch-availability-empty">
        <h2>{t("noSlots")}</h2>
        <p>{emptyMessage ?? t("tryAnother")}</p>
      </div>
    );
  }

  return (
    <div className="pitch-availability-list" aria-label={t("availableSlots")}>
      {slots.map((slot) => {
        const key = `${slot.resourceId}:${slot.startsAt}`;
        const display = pitchReservationTimeLabel(
          slot.startsAt,
          slot.endsAt,
          slot.timeZone,
          language === "ar" ? "ar-TN-u-nu-latn" : language,
        );
        const hasBookingIntent =
          bookingIntent?.resourceId === slot.resourceId && bookingIntent.startsAt === slot.startsAt;
        return (
          <article className="panel pitch-availability-card" key={key}>
            <div>
              <p className="pitch-availability-card__eyebrow">
                {t("availableField")}
                {slot.place.submissionOrigin ? (
                  <>
                    {" "}
                    · {t(slot.place.submissionOrigin === "FANHUB" ? "byFanOption" : "ownerOption")}
                  </>
                ) : null}
              </p>
              <h2>{slot.place.name}</h2>
              <p>
                {slot.resourceName} · {locationLabel(slot)}
              </p>
              <p>
                {display.device}
                {display.venue ? ` · ${t("venueTime", { zone: display.venue })}` : ""} ·{" "}
                {slot.format.replaceAll("_", " ")}
              </p>
            </div>
            <div className="pitch-availability-card__action">
              <strong>
                {formatPitchHourlyRate(slot.hourlyRateMinor, slot.currency)} {slot.currency}{" "}
                {t("perHour")}
              </strong>
              {onBook ? (
                <button type="button" onClick={() => onBook(slot)} disabled={pending === key}>
                  {pending === key
                    ? t("checking")
                    : hasBookingIntent
                      ? t("continueBooking")
                      : t("reserveTime")}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
