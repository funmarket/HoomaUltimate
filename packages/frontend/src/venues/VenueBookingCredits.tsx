import type { VenueBooking, VenueSlot } from "@hooma/contracts/venues";
import { CalendarDays, Check, Ticket } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useVenuesApi } from "./api";
import { VenueAnswer } from "./VenueAnswer";
import { VenueFeedback } from "./VenueFrame";
import { VenueSheet } from "./VenueSheet";
import { venueOwnerPath } from "./venue-paths";
import { venueDateTime, venueError, venueLocalDate } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";

export function VenueBookingCredits({
  booking,
  owner,
  onChanged,
}: {
  readonly booking: VenueBooking;
  readonly owner: boolean;
  readonly onChanged: (booking: VenueBooking) => void;
}) {
  const api = useVenuesApi();
  const navigate = useNavigate();
  const { t, language } = useVenuesText();
  const [show, setShow] = useState(false);
  const [date, setDate] = useState(() => venueLocalDate(booking.timezone));
  const [slot, setSlot] = useState<VenueSlot>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const key = useRef<{ selection: string; value: string } | null>(null);
  const credit = booking.credit;
  const available =
    booking.status === "CONFIRMED" && (credit?.remaining === null || Boolean(credit?.remaining));
  const classPack = credit?.kind === "CLASS_PACK";
  const gymActive =
    credit?.kind === "GYM_ACCESS" &&
    Date.parse(booking.startsAt) <= Date.now() &&
    Date.parse(booking.endsAt) > Date.now();
  const read = useCallback(
    (signal: AbortSignal) => api.creditAvailability(booking.id, date, signal),
    [api, booking.id, date],
  );
  const slots = useVenueRead(show && available && classPack && !owner && date ? read : null);

  function requestKey(selection: string) {
    if (key.current?.selection !== selection)
      key.current = { selection, value: crypto.randomUUID() };
    return key.current.value;
  }

  async function visit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await api.recordGymVisit(booking.id, {
        revision: booking.revision,
        idempotencyKey: requestKey(String(booking.revision)),
      });
      onChanged(result.booking);
      setShow(false);
      key.current = null;
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function reserve() {
    if (!slot || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await api.reserveClassCredit(booking.id, {
        startsAt: slot.startsAt,
        idempotencyKey: requestKey(slot.startsAt),
      });
      // Open the actual new reservation and reload its canonical booking list.
      navigate(`${venueOwnerPath}?booking=${encodeURIComponent(result.booking.id)}`);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (booking.creditSourceId) return <p className="venues-muted">{t("coveredByPack")}</p>;
  if (!credit) return null;
  if (booking.status === "CANCELLED" || booking.status === "DECLINED") return null;
  return (
    <section className="venues-section">
      <div className="venues-row">
        <Ticket size={20} aria-hidden="true" />
        <strong>{t(classPack ? "classPack" : "gymAccess")}</strong>
      </div>
      {credit.kind === "GYM_ACCESS" && Date.parse(booking.endsAt) <= Date.now() ? (
        <p>{t("expired")}</p>
      ) : credit.remaining === null ? (
        <p>{t("unlimitedVisits")}</p>
      ) : (
        <p>{t("creditsRemaining", { count: credit.remaining, total: credit.limit ?? 0 })}</p>
      )}
      {credit.kind === "GYM_ACCESS" ? (
        <>
          <p>{t("visitsUsed", { count: credit.used })}</p>
          {credit.accessFrom && credit.accessUntil ? (
            <p>
              {credit.accessFrom} – {credit.accessUntil}
            </p>
          ) : null}
        </>
      ) : (
        <p>{t("sessionsReserved", { count: credit.used })}</p>
      )}
      {available && classPack && !owner ? (
        <button type="button" className="venue-booking-action" onClick={() => setShow(true)}>
          {t("reserveCredit")}
        </button>
      ) : null}
      {available && gymActive && owner ? (
        <button
          type="button"
          className="venue-booking-action"
          disabled={pending}
          onClick={() => setShow(!show)}
        >
          <Check size={17} aria-hidden="true" />
          {t("checkIn")}
        </button>
      ) : null}
      {show && available && gymActive && owner ? (
        <div className="venues-row">
          <strong>{t("confirmVisit")}</strong>
          <button
            type="button"
            className="venues-primary"
            disabled={pending}
            onClick={() => void visit()}
          >
            {t(pending ? "loading" : "yes")}
          </button>
        </div>
      ) : null}
      {show && available && classPack && !owner ? (
        <VenueSheet
          title={t("reserveCredit")}
          onClose={() => setShow(false)}
          footer={
            <>
              <VenueFeedback error={error} />
              <button
                type="button"
                className="venues-primary"
                disabled={pending || !slot}
                onClick={() => void reserve()}
              >
                {t(pending ? "loading" : "reserveCredit")}
              </button>
            </>
          }
        >
          <label className="venue-prototype-field">
            {t("date")}
            <input
              type="date"
              min={venueLocalDate(booking.timezone)}
              value={date}
              disabled={pending}
              onChange={(event) => {
                setDate(event.currentTarget.value);
                setSlot(undefined);
                setError("");
              }}
            />
          </label>
          <VenueFeedback
            loading={slots.loading}
            error={slots.error ? venueError(slots.error, t, "readError") : undefined}
            retry={slots.retry}
          />
          {slots.value && !slots.value.slots.some(({ available }) => available) ? (
            <p>{t("noSlots")}</p>
          ) : null}
          <div className="venues-answer-list">
            {slots.value?.slots
              .filter(({ available }) => available)
              .map((item) => (
                <VenueAnswer
                  key={item.startsAt}
                  selected={slot?.startsAt === item.startsAt}
                  icon={<CalendarDays size={20} aria-hidden="true" />}
                  disabled={pending}
                  onClick={() => setSlot(item)}
                >
                  {venueDateTime(item.startsAt, language)}
                </VenueAnswer>
              ))}
          </div>
        </VenueSheet>
      ) : null}
      <VenueFeedback error={show && classPack ? "" : error} />
    </section>
  );
}
