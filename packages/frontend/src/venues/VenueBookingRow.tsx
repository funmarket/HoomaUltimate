import type { VenueBooking, VenueBookingUpdate } from "@hooma/contracts/venues";
import { canCancelVenueBooking } from "@hooma/contracts/venues";
import { CalendarDays } from "lucide-react";
import { useRef, useState } from "react";
import { useHighlight } from "./use-highlight";
import { useVenuesApi } from "./api";
import { venueDateTime, venueError, venueMoney } from "./venue-presentation";
import { useVenuesText } from "./use-venues-text";
import { VenueOpenMatchManager, VenueParticipantAnswers } from "./VenueOpenMatchManager";
import { VenueBookingChangeSheet } from "./VenueBookingChangeSheet";
import { VenueBookingCredits } from "./VenueBookingCredits";
import { VenueFeedback } from "./VenueFrame";

export function VenueBookingRow({
  booking,
  owner,
  highlighted,
  changed,
}: {
  readonly booking: VenueBooking;
  readonly owner: boolean;
  readonly highlighted: boolean;
  readonly changed: (booking: VenueBooking) => void;
}) {
  const api = useVenuesApi();
  const { t, catalogue, language } = useVenuesText();
  const row = useHighlight(highlighted);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<VenueBookingUpdate["status"] | null>(null);
  const [request, setRequest] = useState<"EXTENSION" | "CUSTOM" | null>(null);
  const active =
    (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
    new Date(booking.endsAt).getTime() > Date.now();
  // The server's own rule for who may still cancel; an unanswered request is declined instead.
  const cancellable =
    (!owner || booking.status === "CONFIRMED") &&
    canCancelVenueBooking(booking, owner ? "OWNER" : "CUSTOMER", new Date());

  async function execute(action: () => Promise<{ booking: VenueBooking }>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await action();
      changed(result.booking);
      setConfirm(null);
      setRequest(null);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function status(next: VenueBookingUpdate["status"], label: Parameters<typeof t>[0]) {
    return (
      <button
        type="button"
        className="hooma-touch-action"
        disabled={pending}
        onClick={() => setConfirm(next)}
      >
        {t(label)}
      </button>
    );
  }

  return (
    <article
      className="venues-owner-booking"
      id={`venue-booking-${booking.id}`}
      ref={row}
      tabIndex={-1}
    >
      <div className="venues-row">
        <CalendarDays size={20} aria-hidden="true" />
        <h3 dir="auto">{booking.listingTitle}</h3>
        <strong>{t(booking.status)}</strong>
      </div>
      <p dir="auto">
        {booking.optionName} · {venueMoney(booking.totalMinor, booking.currency, language)}
      </p>
      <p>
        {venueDateTime(booking.startsAt, language)} – {venueDateTime(booking.endsAt, language)}
      </p>
      {!booking.creditSourceId ? <p>{t(booking.paymentMethod)}</p> : null}
      {booking.contactPhone ? (
        <p>
          <a dir="ltr" href={`tel:${booking.contactPhone}`}>
            {booking.contactPhone}
          </a>
        </p>
      ) : null}
      {booking.notes ? <p dir="auto">{booking.notes}</p> : null}
      {booking.guestAnswers?.length ? (
        <dl className="venues-quote">
          {booking.guestAnswers.map((answer) => (
            <div key={answer.id}>
              <dt>{catalogue(answer.label)}</dt>
              <dd dir="auto">
                {typeof answer.value === "number"
                  ? new Intl.NumberFormat(language).format(answer.value)
                  : answer.kind === "choice"
                    ? catalogue(answer.value)
                    : answer.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {booking.instructions ? <p dir="auto">{booking.instructions}</p> : null}
      {!owner ? (
        <VenueOpenMatchManager booking={booking} onChanged={changed} />
      ) : booking.openMatch?.joined ? (
        <VenueParticipantAnswers bookingId={booking.id} />
      ) : null}
      <VenueBookingCredits booking={booking} owner={owner} onChanged={changed} />
      <VenueFeedback error={error} />
      {active ? (
        <div className="venues-row">
          {owner && booking.status === "PENDING" ? status("CONFIRMED", "confirmBooking") : null}
          {owner && booking.status === "PENDING" ? status("DECLINED", "declineBooking") : null}
          {cancellable ? status("CANCELLED", "cancelBooking") : null}
          {!owner &&
          booking.status === "CONFIRMED" &&
          !booking.credit &&
          !booking.creditSourceId ? (
            <button
              type="button"
              className="hooma-touch-action"
              disabled={pending}
              onClick={() => {
                setConfirm(null);
                setRequest("EXTENSION");
              }}
            >
              {t("extendBooking")}
            </button>
          ) : null}
          {!owner ? (
            <button
              type="button"
              className="hooma-touch-action"
              disabled={pending}
              onClick={() => {
                setConfirm(null);
                setRequest("CUSTOM");
              }}
            >
              {t("customRequest")}
            </button>
          ) : null}
        </div>
      ) : null}
      {confirm ? (
        <div className="venues-row">
          <strong>{t("confirmChange", { status: t(confirm) })}</strong>
          <button
            type="button"
            className="hooma-touch-action"
            disabled={pending}
            onClick={() =>
              void execute(() =>
                api.updateBooking(booking.id, { revision: booking.revision, status: confirm }),
              )
            }
          >
            {t("yes")}
          </button>
          <button
            type="button"
            className="hooma-touch-action"
            disabled={pending}
            onClick={() => setConfirm(null)}
          >
            {t("back")}
          </button>
        </div>
      ) : null}
      {request ? (
        <VenueBookingChangeSheet
          key={request}
          booking={booking}
          kind={request}
          onClose={() => setRequest(null)}
          onChanged={changed}
        />
      ) : null}
      {booking.requests?.map((change) => (
        <div className="venues-change" key={change.id}>
          <strong>
            {t(change.kind)} · {t(change.status)}
          </strong>
          {change.message ? <p dir="auto">{change.message}</p> : null}
          {change.additionalUnits ? (
            <p>{t("unitsCount", { count: change.additionalUnits })}</p>
          ) : null}
          {change.endsAt ? <p>{venueDateTime(change.endsAt, language)}</p> : null}
          {change.addedMinor !== null ? (
            <p>
              {t("extraFee", { amount: venueMoney(change.addedMinor, booking.currency, language) })}
            </p>
          ) : null}
          {owner && change.status === "PENDING" ? (
            <div className="venues-row">
              {(change.kind === "CUSTOM" ? ["FOLLOW_UP", "REFUSED"] : ["APPROVED", "REFUSED"]).map(
                (next) => (
                  <button
                    key={next}
                    type="button"
                    className="hooma-touch-action"
                    disabled={pending}
                    onClick={() =>
                      void execute(() =>
                        api.decideBookingChange(booking.id, change.id, {
                          revision: booking.revision,
                          status: next as "APPROVED" | "REFUSED" | "FOLLOW_UP",
                        }),
                      )
                    }
                  >
                    {t(next as "APPROVED" | "REFUSED" | "FOLLOW_UP")}
                  </button>
                ),
              )}
            </div>
          ) : null}
        </div>
      ))}
    </article>
  );
}
