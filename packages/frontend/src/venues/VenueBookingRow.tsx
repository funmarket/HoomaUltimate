import type { VenueBooking, VenueBookingUpdate } from "@hooma/contracts/venues";
import { canCancelVenueBooking } from "@hooma/contracts/venues";
import { AccountMenuWhistleIcon } from "@hooma/ui/shell";
import { useContext, useRef, useState } from "react";
import { VenueWhistle } from "./venue-whistle";
import { ShareIcon } from "../ui/HoomaIcons";
import { useHighlight } from "./use-highlight";
import { useVenuesApi } from "./api";
import { venueDateTime, venueError, venueMoney, venueTimeRange } from "./venue-presentation";
import { useVenuesText } from "./use-venues-text";
import {
  VenueOpenSpotsSheet,
  VenueParticipantAnswers,
  VenueShareSheet,
} from "./VenueOpenMatchManager";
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
  const [request, setRequest] = useState<
    "EXTENSION" | "CUSTOM" | "SPOTS" | "SHARE" | "WHISTLE" | null
  >(null);
  const Whistle = useContext(VenueWhistle);
  const active =
    (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
    new Date(booking.endsAt).getTime() > Date.now();
  // The server's own rule for who may still cancel; an unanswered request is declined instead.
  const cancellable =
    (!owner || booking.status === "CONFIRMED") &&
    canCancelVenueBooking(booking, owner ? "OWNER" : "CUSTOMER", new Date());

  const upcoming =
    !owner && booking.status === "CONFIRMED" && Date.parse(booking.startsAt) > Date.now();
  const match = booking.openMatch;
  const shareable = upcoming && Boolean(match?.open && match.remaining > 0);

  function action(next: NonNullable<typeof request>, label: Parameters<typeof t>[0]) {
    return (
      <button
        type="button"
        className="venue-booking-action"
        disabled={pending}
        onClick={() => {
          setConfirm(null);
          setRequest(next);
        }}
      >
        {t(label)}
      </button>
    );
  }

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

  function status(
    next: VenueBookingUpdate["status"],
    label: Parameters<typeof t>[0],
    className = "venue-booking-action",
  ) {
    return (
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => setConfirm(next)}
      >
        {t(label)}
      </button>
    );
  }

  return (
    <article
      className={owner ? "venue-booking" : "venue-information venue-booking"}
      id={`venue-booking-${booking.id}`}
      ref={row}
      tabIndex={-1}
    >
      <div className="venue-booking-head">
        <div className="venue-booking-title">
          <strong dir="auto">{booking.listingTitle}</strong>
          <span className="venue-booking-status">{t(booking.status)}</span>
        </div>
        {active && Whistle ? (
          <button
            type="button"
            className="venue-booking-action venue-booking-whistle"
            aria-haspopup="dialog"
            onClick={() => {
              setConfirm(null);
              setRequest("WHISTLE");
            }}
          >
            <AccountMenuWhistleIcon />
            {t("bookingWhistle")}
          </button>
        ) : null}
        {active && shareable ? (
          <button
            type="button"
            className="venue-booking-share"
            aria-label={t("shareLink")}
            aria-haspopup="dialog"
            disabled={pending}
            onClick={() => {
              setConfirm(null);
              setRequest("SHARE");
            }}
          >
            <ShareIcon size={20} />
          </button>
        ) : null}
      </div>
      <small>{venueTimeRange(booking.startsAt, booking.endsAt, language)}</small>
      <small dir="auto">
        {[
          booking.optionName,
          venueMoney(booking.totalMinor, booking.currency, language),
          booking.creditSourceId ? null : t(booking.paymentMethod),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {booking.notes ? <small dir="auto">{booking.notes}</small> : null}
      {owner ? (
        <>
          {booking.guestAnswers?.map((answer) => (
            <small key={answer.id} dir="auto">
              {catalogue(answer.label)}:{" "}
              {typeof answer.value === "number"
                ? new Intl.NumberFormat(language).format(answer.value)
                : answer.kind === "choice"
                  ? catalogue(answer.value)
                  : answer.value}
            </small>
          ))}
          {booking.contactPhone ? (
            <a className="venue-booking-phone" dir="ltr" href={`tel:${booking.contactPhone}`}>
              {booking.contactPhone}
            </a>
          ) : null}
        </>
      ) : null}
      {booking.instructions ? <p dir="auto">{booking.instructions}</p> : null}
      {match?.open ? (
        <span className="venue-booking-match">{t("spotsNotice", { count: match.remaining })}</span>
      ) : null}
      {owner && match?.joined ? <VenueParticipantAnswers bookingId={booking.id} /> : null}
      <VenueBookingCredits booking={booking} owner={owner} onChanged={changed} />
      <VenueFeedback error={error} />
      {active ? (
        <div className="venue-booking-actions">
          {owner && booking.status === "PENDING" ? status("CONFIRMED", "confirmBooking") : null}
          {owner && booking.status === "PENDING" ? status("DECLINED", "declineBooking") : null}
          {!owner && booking.status === "CONFIRMED" && !booking.credit && !booking.creditSourceId
            ? action("EXTENSION", "extendBooking")
            : null}
          {!owner ? action("CUSTOM", "customRequest") : null}
          {upcoming && (booking.canOpenMatch || match)
            ? action("SPOTS", match?.open ? "manageOpenSpots" : "flipOpenMatch")
            : null}
          {cancellable ? status("CANCELLED", "cancelShort", "venue-booking-cancel") : null}
        </div>
      ) : null}
      {confirm ? (
        <div className="venue-booking-actions">
          <strong>{t("confirmChange", { status: t(confirm) })}</strong>
          <button
            type="button"
            className="venue-booking-action"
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
            className="venue-booking-action"
            disabled={pending}
            onClick={() => setConfirm(null)}
          >
            {t("back")}
          </button>
        </div>
      ) : null}
      {request === "WHISTLE" && Whistle ? (
        <Whistle
          bookingId={booking.id}
          title={booking.listingTitle}
          onClose={() => setRequest(null)}
        />
      ) : null}
      {request === "SPOTS" ? (
        <VenueOpenSpotsSheet
          booking={booking}
          onClose={() => setRequest(null)}
          onChanged={changed}
        />
      ) : null}
      {request === "SHARE" ? (
        <VenueShareSheet booking={booking} onClose={() => setRequest(null)} />
      ) : null}
      {request === "EXTENSION" || request === "CUSTOM" ? (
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
            <div className="venue-booking-actions">
              {(change.kind === "CUSTOM" ? ["FOLLOW_UP", "REFUSED"] : ["APPROVED", "REFUSED"]).map(
                (next) => (
                  <button
                    key={next}
                    type="button"
                    className="venue-booking-action"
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
