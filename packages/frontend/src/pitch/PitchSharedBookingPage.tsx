import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PitchSharedBooking } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";

const STATE_LABEL: Record<PitchSharedBooking["state"], string> = {
  AWAITING_CONFIRMATION: "Waiting for the venue to confirm",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  COMPLETED: "Played",
};

function when(shared: PitchSharedBooking): string {
  const options = { timeZone: shared.timeZone ?? "UTC" } as const;
  const start = new Date(shared.startsAt);
  const end = new Date(shared.endsAt);
  return `${start.toLocaleDateString(undefined, { ...options, dateStyle: "full" })}, ${start.toLocaleTimeString(undefined, { ...options, timeStyle: "short" })}–${end.toLocaleTimeString(undefined, { ...options, timeStyle: "short" })}`;
}

/** Public, read-only preview of a booking someone chose to share. */
export function PitchSharedBookingPage({ token }: { readonly token: string }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [shared, setShared] = useState<PitchSharedBooking | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setShared(null);
    setMissing(false);
    setFailed(false);
    void api
      .getSharedBooking(token)
      .then((result) => current && setShared(result))
      .catch((reason: unknown) => {
        if (!current) return;
        if (reason instanceof Error && "status" in reason && reason.status === 404)
          setMissing(true);
        else setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [api, token]);

  return (
    <div className="hooma-lane--content">
      <section className="pitch-shared-booking">
        {missing ? (
          <section className="panel" role="status">
            <h1>This booking link is no longer available</h1>
            <p>The person who shared it may have stopped sharing.</p>
            <Link to="/pitch">Find a Pitch</Link>
          </section>
        ) : failed ? (
          <section className="panel" role="alert">
            <h1>Unable to load this booking</h1>
            <p>Check your connection and open the link again.</p>
          </section>
        ) : !shared ? (
          <p role="status">Loading booking…</p>
        ) : (
          <article className="panel pitch-shared-booking__card">
            <p className="pitch-detail-hero__eyebrow">PITCH BOOKING</p>
            <h1>
              We booked {shared.placeName} · {shared.fieldName}
            </h1>
            <p>{when(shared)}</p>
            <p className="muted">
              {shared.format.replaceAll("_", " ").toLowerCase()}
              {shared.city ? ` · ${shared.city}` : ""}
            </p>
            <p
              className={`pitch-shared-booking__state pitch-shared-booking__state--${shared.state.toLowerCase()}`}
            >
              {STATE_LABEL[shared.state]}
            </p>
            <p className="muted">
              {shared.state === "CANCELLED"
                ? "This booking was cancelled."
                : shared.state === "AWAITING_CONFIRMATION"
                  ? "The venue has not confirmed this time yet."
                  : shared.canJoin
                    ? "The venue confirmed this time."
                    : "This game has already started."}
            </p>
            {shared.playEventId && shared.state !== "CANCELLED" ? (
              <Link
                className="pitch-action pitch-action--active"
                to={`/events/${shared.playEventId}`}
              >
                Join the game
              </Link>
            ) : null}
            <Link to={`/pitch/${shared.placeId}`}>View the venue</Link>
          </article>
        )}
      </section>
    </div>
  );
}
