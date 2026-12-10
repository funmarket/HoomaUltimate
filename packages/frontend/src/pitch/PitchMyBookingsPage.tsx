import { useEffect, useMemo, useState } from "react";
import type { PitchBookingReadItem, PitchBookingReadPage } from "@hooma/contracts/pitch";
import { Link } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchBookingCard } from "./PitchBookingCard";
import { PitchStandingNotice } from "./PitchYellowCard";

type Tab = "UPCOMING" | "PAST";

export function PitchMyBookingsPage() {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [items, setItems] = useState<readonly PitchBookingReadItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("UPCOMING");

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    setItems([]);
    setNextCursor(null);
    void api
      .listMyBookings({ limit: 20 })
      .then((page: PitchBookingReadPage) => {
        if (!current) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((reason: unknown) => {
        if (current) setError(protectedError(reason, "Unable to load your Pitch bookings"));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, protectedError]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await api.listMyBookings({ limit: 20, cursor: nextCursor });
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(protectedError(reason, "Unable to load more bookings"));
    } finally {
      setLoadingMore(false);
    }
  }

  const now = Date.now();
  const upcoming = items.filter(
    (booking) => booking.status === "ACTIVE" && new Date(booking.endsAt).getTime() > now,
  );
  const past = items.filter((booking) => !upcoming.includes(booking));
  const shown = tab === "UPCOMING" ? upcoming : past;

  return (
    <div className="hooma-lane--content">
      <section className="pitch-bookings-page">
        <div className="pitch-bookings-page__heading">
          <div>
            <p className="pitch-detail-hero__eyebrow">PITCH</p>
            <h1>My bookings</h1>
            <p className="muted">Your reservations and what the venue has confirmed.</p>
          </div>
          <Link className="pitch-back-link" to="/pitch">
            Find a field
          </Link>
        </div>
        <PitchStandingNotice />
        {items.length ? (
          <div className="pitch-bookings-tabs" role="group" aria-label="Show bookings">
            {(["UPCOMING", "PAST"] as const).map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={tab === choice}
                className={tab === choice ? "is-selected" : undefined}
                onClick={() => setTab(choice)}
              >
                {choice === "UPCOMING" ? `Upcoming (${upcoming.length})` : `Past (${past.length})`}
              </button>
            ))}
          </div>
        ) : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        {loading ? <p role="status">Loading your bookings…</p> : null}
        {!loading && !error && items.length === 0 ? (
          <div className="panel pitch-bookings-page__empty">
            <h2>No bookings yet</h2>
            <p className="muted">Reservations you make will appear here.</p>
            <Link className="pitch-action pitch-action--active" to="/pitch">
              Search available fields
            </Link>
          </div>
        ) : null}
        {items.length && shown.length === 0 ? (
          <p className="muted" role="status">
            {tab === "UPCOMING" ? "No upcoming reservations." : "No past reservations yet."}
          </p>
        ) : null}
        {shown.length ? (
          <div className="pitch-bookings-list">
            {shown.map((booking) => (
              <PitchBookingCard key={booking.id} booking={booking} />
            ))}
          </div>
        ) : null}
        {nextCursor ? (
          <button
            className="button button--secondary"
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? "Loading…" : "Load more bookings"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
