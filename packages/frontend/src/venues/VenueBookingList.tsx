import type { VenueBooking } from "@hooma/contracts/venues";
import { useCallback, useState, type ReactNode } from "react";
import { useVenuesApi } from "./api";
import { venueError } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueBookingRow } from "./VenueBookingRow";
import { VenueFeedback } from "./VenueFrame";

function BookingPages({
  owner,
  omit,
}: {
  readonly owner: boolean;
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
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {value && !bookings.length && !omit ? <p>{t("noBookings")}</p> : null}
      {bookings.map((booking) => (
        <VenueBookingRow
          key={booking.id}
          booking={{ ...booking, ...patches[booking.id] }}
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

export function VenueBookingList({
  owner,
  children,
  omit,
}: {
  readonly owner: boolean;
  readonly children?: ReactNode;
  readonly omit?: string | undefined;
}) {
  return (
    <>
      {children}
      <BookingPages owner={owner} omit={omit} />
    </>
  );
}

export function VenueDeepBooking({ id }: { readonly id: string }) {
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const read = useCallback((signal: AbortSignal) => api.booking(id, signal), [api, id]);
  const { value, loading, error, retry } = useVenueRead(read);
  const [changed, setChanged] = useState<VenueBooking>();
  return value ? (
    <VenueBookingList owner={value.viewerRole === "OWNER"} omit={id}>
      <VenueBookingRow
        booking={{ ...value.booking, ...changed }}
        owner={value.viewerRole === "OWNER"}
        highlighted
        changed={setChanged}
      />
    </VenueBookingList>
  ) : (
    <VenueFeedback
      loading={loading}
      error={error ? venueError(error, t, "readError") : undefined}
      retry={retry}
    />
  );
}
