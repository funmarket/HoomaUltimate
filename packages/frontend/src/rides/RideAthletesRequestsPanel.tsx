import { useEffect, useMemo, useState } from "react";
import type { RideRequestCommunityFeedItem } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";

/**
 * Open Ride requests addressed to one Athletes community. Reads only the exact scoped Ride feed
 * for this community, so a driver finds a post without being given its ID and without the public
 * list or a HOOMA community ID. Each card opens the exact scoped detail.
 */
export function RideAthletesRequestsPanel({
  athletesCommunityId,
}: {
  readonly athletesCommunityId: string;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [items, setItems] = useState<RideRequestCommunityFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setItems([]);
    setError("");
    setLoading(true);
    api
      .listAthletesCommunityRequests(athletesCommunityId, { limit: 30 })
      .then((feed) => {
        if (active) setItems(feed.items.filter((item) => Date.parse(item.expiresAt) > Date.now()));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            protectedError(reason, errorMessage(reason, "Ride requests could not be loaded")),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, athletesCommunityId, protectedError]);

  if (loading) return null;
  if (!items.length && !error) return null;
  return (
    <section className="athletes-surface athletes-section" aria-label="Ride requests">
      <h2>Ride requests</h2>
      {error ? <p className="error-box">{error}</p> : null}
      <div className="ride-recent-list">
        {items.map((item) => (
          <article className="ride-recent-card ride-recent-card--request" key={item.id}>
            <span className="ride-recent-card__body">
              <strong dir="auto">{destinationLabel(item.destination)}</strong>
              <span>
                {formatRideTime(item.desiredDepartureAt)} · {item.passengerCount} passenger
                {item.passengerCount === 1 ? "" : "s"}
              </span>
              <span dir="auto">Pickup area: {item.pickupAreaLabel}</span>
              <span className="ride-recent-card__meta">
                <RideCompensationBadge terms={item.compensationTerms} mode="request" />
              </span>
              <span className="ride-recent-card__actions">
                <a
                  className="ride-link"
                  href={`/rides/requests/${encodeURIComponent(item.id)}?athletes=${encodeURIComponent(athletesCommunityId)}`}
                >
                  Open request
                </a>
              </span>
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}
