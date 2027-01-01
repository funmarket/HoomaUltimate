import type {
  VenueBooking,
  VenueBookingRequestInput,
  VenueBookingResult,
} from "@hooma/contracts/venues";
import { useCallback, useRef, useState } from "react";
import { useVenuesText } from "./use-venues-text";
import { useVenuesApi } from "./api";
import { VenueSheet } from "./VenueSheet";
import { VenueFeedback } from "./VenueFrame";
import { useVenueRead } from "./use-venue-read";
import { venueDateTime, venueMoney, venueError } from "./venue-presentation";

export function VenueBookingChangeSheet({
  booking,
  kind,
  onClose,
  onChanged,
}: {
  booking: VenueBooking;
  kind: "EXTENSION" | "CUSTOM";
  onClose: () => void;
  onChanged: (booking: VenueBooking) => void;
}) {
  const { t, language } = useVenuesText();
  const api = useVenuesApi();
  const [additionalUnits, setUnits] = useState(1);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const read = useCallback(
    (signal: AbortSignal) =>
      api.previewBookingExtension(
        booking.id,
        { revision: booking.revision, additionalUnits },
        signal,
      ),
    [api, booking.id, booking.revision, additionalUnits],
  );
  const preview = useVenueRead(kind === "EXTENSION" ? read : null);
  const max = preview.value?.maxAdditionalUnits ?? additionalUnits;
  async function submit() {
    if (locked.current || (kind === "EXTENSION" && !preview.value)) return;
    const input: VenueBookingRequestInput =
      kind === "EXTENSION" && preview.value
        ? {
            kind,
            revision: booking.revision,
            additionalUnits,
            expectedTotalMinor: preview.value.totalMinor,
            expectedEndsAt: preview.value.endsAt,
          }
        : { kind: "CUSTOM", revision: booking.revision, message };
    locked.current = true;
    setPending(true);
    setError("");
    try {
      const result: VenueBookingResult = await api.requestBookingChange(booking.id, input);
      onChanged(result.booking);
      onClose();
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
      if (kind === "EXTENSION") preview.retry();
    } finally {
      locked.current = false;
      setPending(false);
    }
  }
  const title = t(kind === "EXTENSION" ? "extendBooking" : "customOrderTitle");
  return (
    <VenueSheet
      title={title}
      onClose={onClose}
      onSubmit={() => void submit()}
      footer={
        <>
          {error ? <p role="alert">{error}</p> : null}
          <button
            type="submit"
            className="venues-primary"
            disabled={pending || (kind === "EXTENSION" && !preview.value)}
          >
            {t(kind === "EXTENSION" ? "requestExtensionQuestion" : "sendRequest")}
          </button>
        </>
      }
    >
      <div className="venue-information">
        <strong>{booking.listingTitle}</strong>
        <small>
          {t("original")} · {venueDateTime(booking.startsAt, language)} –{" "}
          {venueDateTime(booking.endsAt, language)}
        </small>
      </div>
      {kind === "EXTENSION" ? (
        <>
          <VenueFeedback
            loading={preview.loading}
            error={preview.error ? t("extensionUnavailable") : undefined}
            retry={preview.retry}
          />
          <label className="venue-prototype-field">
            {t("revisedBookingQuestion")}
            <select
              value={additionalUnits}
              onChange={(e) => setUnits(Number(e.currentTarget.value))}
            >
              {Array.from({ length: max }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {t("unitsCount", { count: i + 1 })}
                </option>
              ))}
            </select>
          </label>
          {preview.value ? (
            <dl className="venue-information__facts">
              <div>
                <dt>{t("revisedTime")}</dt>
                <dd>{venueDateTime(preview.value.endsAt, language)}</dd>
              </div>
              <div>
                <dt>{t("additionalPrice")}</dt>
                <dd>{venueMoney(preview.value.addedMinor, booking.currency, language)}</dd>
              </div>
              <div>
                <dt>{t("revisedTotal")}</dt>
                <dd>{venueMoney(preview.value.totalMinor, booking.currency, language)}</dd>
              </div>
            </dl>
          ) : null}
          <p className="venue-prototype-note">{t("extensionUnchanged")}</p>
        </>
      ) : (
        <>
          <label className="venue-prototype-field">
            {t("customNeedsQuestion")}
            <textarea
              required
              placeholder={t("customPlaceholder")}
              maxLength={240}
              rows={4}
              value={message}
              onChange={(event) => setMessage(event.currentTarget.value)}
            />
          </label>
          <p className="venue-prototype-note">{t("customUnchanged")}</p>
        </>
      )}
    </VenueSheet>
  );
}
