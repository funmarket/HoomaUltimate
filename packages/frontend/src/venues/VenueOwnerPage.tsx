import {
  venueListingInputSchema,
  type VenueBooking,
  type VenueBookingUpdate,
  type VenueListing,
} from "@hooma/contracts/venues";
import { CalendarDays, Plus, Ticket, Pencil, Eye, EyeOff, Dumbbell } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useVenuesApi } from "./api";
import { listingActivity } from "./venue-catalogue";
import {
  venueDetailPath,
  venueEditPath,
  venueNewPath,
  venueOwnerPath,
  venuesPath,
} from "./venue-paths";
import { venueDateTime, venueError, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { JoinedVenueOpenMatches } from "./VenueOpenMatches";
import { VenueOpenMatchManager, VenueParticipantAnswers } from "./VenueOpenMatchManager";
import { VenueBookingCredits } from "./VenueBookingCredits";
import { VenueFeedback, VenueFrame } from "./VenueFrame";

function OwnerListingCard({
  listing,
  changed,
}: {
  readonly listing: VenueListing;
  readonly changed: (listing: VenueListing) => void;
}) {
  const api = useVenuesApi();
  const { t, catalogue, language } = useVenuesText();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    if (pending) return;
    const { id, revision } = listing;
    setPending(true);
    setError("");
    try {
      const next = venueListingInputSchema
        .strip()
        .parse({ ...listing, published: !listing.published });
      const result = await api.update(id, { revision, listing: next });
      changed(result.listing);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="venues-owner-row">
      <span className="venues-owner-icon">
        {listing.kind === "GYM" ? (
          <Dumbbell size={23} aria-hidden="true" />
        ) : listing.kind === "CLASS" ? (
          <CalendarDays size={23} aria-hidden="true" />
        ) : (
          <Ticket size={23} aria-hidden="true" />
        )}
      </span>
      <div className="venues-owner-body">
        <h3 dir="auto">{listing.title}</h3>
        <small>
          {listingActivity(listing, catalogue)} · {t(listing.published ? "published" : "unlisted")}
        </small>
        <p dir="auto">
          {[
            listing.place?.name ?? t("independent"),
            listing.place?.city ?? listing.standaloneLocation?.city,
            listing.place?.address,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {listing.options[0] ? (
          <strong className="venues-owner-price">
            {venueMoney(listing.options[0].priceMinor, listing.currency, language)} ·{" "}
            {t(listing.options[0].unit)}
          </strong>
        ) : null}
        <div className="venues-owner-actions">
          <Link to={venueEditPath(listing.id)} className="venues-text-action">
            <Pencil size={16} aria-hidden="true" />
            {t("edit")}
          </Link>
          <button
            className="venues-text-action"
            type="button"
            disabled={pending}
            onClick={() => void toggle()}
          >
            <EyeOff size={16} aria-hidden="true" />
            {t(listing.published ? "unlist" : "publish")}
          </button>
          {listing.published ? (
            <Link to={venueDetailPath(listing.id)} className="venues-text-action">
              <Eye size={16} aria-hidden="true" />
              {t("viewListing")}
            </Link>
          ) : null}
        </div>
        <VenueFeedback error={error} />
      </div>
    </article>
  );
}

function OwnerListings() {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const read = useCallback((signal: AbortSignal) => api.mine(undefined, signal), [api]);
  const { value, loading, error, retry } = useVenueRead(read);
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof api.mine>>>();
  const [patches, setPatches] = useState<Record<string, VenueListing>>({});
  const [pending, setPending] = useState(false);
  const [moreError, setMoreError] = useState("");
  const nextCursor = extra ? extra.nextCursor : value?.nextCursor;
  const listings = [...(value?.listings ?? []), ...(extra?.listings ?? [])];

  async function more() {
    if (!nextCursor || pending) return;
    setPending(true);
    setMoreError("");
    try {
      const result = await api.mine(nextCursor);
      setExtra((previous) => ({
        ...result,
        listings: [...(previous?.listings ?? []), ...result.listings],
      }));
    } catch (reason) {
      setMoreError(venueError(reason, t, "readError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {value && !listings.length ? <p>{t("noListings")}</p> : null}
      {listings.map((listing) => (
        <OwnerListingCard
          key={listing.id}
          listing={patches[listing.id] ?? listing}
          changed={(result) => setPatches((current) => ({ ...current, [result.id]: result }))}
        />
      ))}
      <VenueFeedback error={moreError} />
      {nextCursor ? (
        <button
          type="button"
          className="hooma-touch-action"
          disabled={pending}
          onClick={() => void more()}
        >
          {t(pending ? "loading" : "more")}
        </button>
      ) : null}
    </>
  );
}

function BookingRow({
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
  const row = useRef<HTMLElement>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<VenueBookingUpdate["status"] | null>(null);
  const [request, setRequest] = useState<"EXTENSION" | "CUSTOM" | null>(null);
  const [units, setUnits] = useState(1);
  const [message, setMessage] = useState("");
  const active =
    (booking.status === "PENDING" || booking.status === "CONFIRMED") &&
    new Date(booking.endsAt).getTime() > Date.now();
  const beforeStart = new Date(booking.startsAt).getTime() > Date.now();

  useEffect(() => {
    if (highlighted && row.current) {
      row.current.scrollIntoView({ block: "nearest" });
      row.current.focus({ preventScroll: true });
    }
  }, [highlighted]);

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
      setMessage("");
      setUnits(1);
    } catch (reason) {
      setError(venueError(reason, t, "saveError"));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request) return;
    const { revision } = booking;
    await execute(() =>
      api.requestBookingChange(
        booking.id,
        request === "EXTENSION"
          ? { revision, kind: request, additionalUnits: units }
          : { revision, kind: request, message },
      ),
    );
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
          {owner && booking.status === "PENDING" && beforeStart
            ? status("CONFIRMED", "confirmBooking")
            : null}
          {owner && booking.status === "PENDING" && beforeStart
            ? status("DECLINED", "declineBooking")
            : null}
          {beforeStart && (!owner || booking.status === "CONFIRMED")
            ? status("CANCELLED", "cancelBooking")
            : null}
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
        <form className="venues-fields" onSubmit={(event) => void submitRequest(event)}>
          {request === "EXTENSION" ? (
            <label className="hooma-touch-field">
              {t("extraUnits")}
              <input
                type="number"
                required
                min={1}
                max={13}
                value={units || ""}
                onChange={(event) => setUnits(Number(event.currentTarget.value))}
              />
            </label>
          ) : (
            <label className="hooma-touch-field">
              {t("customRequest")}
              <textarea
                value={message}
                required
                maxLength={2000}
                onChange={(event) => setMessage(event.currentTarget.value)}
              />
            </label>
          )}
          <div className="venues-row">
            <button type="submit" className="venues-primary" disabled={pending}>
              {t("sendRequest")}
            </button>
            <button
              type="button"
              className="hooma-touch-action"
              disabled={pending}
              onClick={() => setRequest(null)}
            >
              {t("back")}
            </button>
          </div>
        </form>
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

function BookingList({
  owner,
  children,
  omit,
}: {
  readonly owner: boolean;
  readonly children?: ReactNode;
  readonly omit?: string | undefined;
}) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const scope = owner ? "owner" : "customer";
  const read = useCallback((signal: AbortSignal) => api.bookings({ scope }, signal), [api, scope]);
  const { value, loading, error, retry } = useVenueRead(read);
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof api.bookings>>>();
  const [patches, setPatches] = useState<Record<string, VenueBooking>>({});
  const [pending, setPending] = useState(false);
  const [moreError, setMoreError] = useState("");
  const after = extra ? extra.nextCursor : value?.nextCursor;
  const bookings = [...(value?.bookings ?? []), ...(extra?.bookings ?? [])].filter(
    ({ id }) => id !== omit,
  );

  async function more() {
    if (!after || pending) return;
    setPending(true);
    setMoreError("");
    try {
      const result = await api.bookings({ scope, after });
      setExtra((previous) => ({
        ...result,
        bookings: [...(previous?.bookings ?? []), ...result.bookings],
      }));
    } catch (reason) {
      setMoreError(venueError(reason, t, "readError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {children}
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {value && !bookings.length && !omit ? <p>{t("noBookings")}</p> : null}
      {bookings.map((booking) => (
        <BookingRow
          key={booking.id}
          booking={patches[booking.id] ?? booking}
          owner={owner}
          highlighted={false}
          changed={(result) => setPatches((current) => ({ ...current, [result.id]: result }))}
        />
      ))}
      <VenueFeedback error={moreError} />
      {after ? (
        <button
          type="button"
          className="hooma-touch-action"
          disabled={pending}
          onClick={() => void more()}
        >
          {t(pending ? "loading" : "more")}
        </button>
      ) : null}
    </>
  );
}

function DeepBooking({ id }: { readonly id: string }) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const read = useCallback((signal: AbortSignal) => api.booking(id, signal), [api, id]);
  const { value, loading, error, retry } = useVenueRead(read);
  const [changed, setChanged] = useState<VenueBooking>();
  return value ? (
    <BookingList owner={value.viewerRole === "OWNER"} omit={id}>
      <BookingRow
        booking={changed ?? value.booking}
        owner={value.viewerRole === "OWNER"}
        highlighted
        changed={setChanged}
      />
    </BookingList>
  ) : (
    <VenueFeedback
      loading={loading}
      error={error ? venueError(error, t, "readError") : undefined}
      retry={retry}
    />
  );
}

export function VenueOwnerPage() {
  const { t } = useVenuesText();
  const [params, setParams] = useSearchParams();
  const booking = params.get("booking");
  const view = booking ? "bookings" : params.get("view");
  const current = view === "bookings" || view === "incoming" ? view : "listings";
  return (
    <VenueFrame title={t("workspace")} backTo={venuesPath}>
      <p className="venues-muted">{t("workspaceIntro")}</p>
      <div className="venues-owner-tabs venues-owner-tabs--main">
        <Link to="/places/mine" className="hooma-touch-action">
          {t("myPlaces")}
        </Link>
        <Link to={venueOwnerPath} className="hooma-touch-action" aria-current="page">
          {t("venueListings")}
        </Link>
      </div>
      <div className="venues-owner-tabs">
        <button
          type="button"
          className="hooma-touch-action"
          aria-pressed={current === "listings"}
          onClick={() => setParams({ view: "listings" })}
        >
          {t("listingsTab")}
        </button>
        <button
          type="button"
          className="hooma-touch-action"
          aria-pressed={current !== "listings"}
          onClick={() => setParams({ view: "bookings" })}
        >
          {t("bookingsTab")}
        </button>
      </div>
      {current === "listings" ? (
        <Link to={venueNewPath} className="venues-primary">
          <Plus size={19} aria-hidden="true" />
          {t("add")}
        </Link>
      ) : (
        <div className="venues-owner-tabs">
          <button
            type="button"
            className="hooma-touch-action"
            aria-pressed={current === "bookings"}
            onClick={() => setParams({ view: "bookings" })}
          >
            {t("myBookings")}
          </button>
          <button
            type="button"
            className="hooma-touch-action"
            aria-pressed={current === "incoming"}
            onClick={() => setParams({ view: "incoming" })}
          >
            {t("incoming")}
          </button>
        </div>
      )}
      {booking ? (
        <DeepBooking key={booking} id={booking} />
      ) : current === "listings" ? (
        <OwnerListings />
      ) : (
        <>
          <BookingList key={current} owner={current === "incoming"} />
          {current === "bookings" ? <JoinedVenueOpenMatches /> : null}
        </>
      )}
    </VenueFrame>
  );
}
