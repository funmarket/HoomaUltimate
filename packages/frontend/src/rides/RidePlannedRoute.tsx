import { useEffect, useMemo, useRef, useState } from "react";
import type { DrivingRoute } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { RideDepartureBasis } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { DrivingJourney } from "../maps/DrivingJourney";
import { createRideApi } from "./api";

type Planned = {
  readonly route: DrivingRoute;
  readonly basis: RideDepartureBasis;
  readonly destination: { readonly label: string } & GeographicCoordinates;
};

/** A calculated route is a snapshot: it is dropped after this long, like the shared journey's. */
const PLANNED_ROUTE_TTL_MS = 5 * 60_000;

/**
 * The Offer owner's own planned route, saved origin through their stops to the public
 * destination, in the shared journey. The arrival time is based on the Offer's own
 * scheduled departure when it is still ahead, never on the moment of calculation; otherwise the
 * journey says it is estimated from now. Nothing is shown when no provider or route is available.
 */
export function RidePlannedRoute({
  offerId,
  journeyKey,
  onRoute,
}: {
  readonly offerId: string;
  /** Draws the calculated route on the Ride page's own map. */
  readonly onRoute: (geometry: DrivingRoute["geometry"] | null) => void;
  /**
   * Changes whenever the Offer's journey inputs (status, departure, origin, stops, destination) change in the
   * page's own state, so an obsolete route is dropped without polling or a second state authority.
   */
  readonly journeyKey: string;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);

  // Any change to the journey the route was calculated for ends it: obsolete geometry, distance and
  // ETA are removed and an in-flight calculation is cancelled.
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
      setPlanned(null);
      setPending(false);
      setMessage("");
    },
    [offerId, journeyKey],
  );

  useEffect(() => {
    if (!planned) return;
    const timeout = window.setTimeout(() => setPlanned(null), PLANNED_ROUTE_TTL_MS);
    return () => window.clearTimeout(timeout);
  }, [planned]);

  useEffect(() => {
    if (!planned) return;
    onRoute(planned.route.geometry);
    return () => onRoute(null);
  }, [planned, onRoute]);

  async function calculate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setMessage("");
    setPlanned(null);
    try {
      const result = await api.plannedRoute(offerId, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setMessage(
          result.reason === "NO_ROUTE"
            ? "No driving route found."
            : "A planned route is currently unavailable.",
        );
        return;
      }
      setPlanned({
        route: result.route,
        basis: result.departureBasis,
        destination: result.destination,
      });
    } catch (reason) {
      if (!controller.signal.aborted) {
        setMessage(protectedError(reason, "A planned route is currently unavailable."));
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  return (
    <div className="ride-group">
      <button
        type="button"
        className="ride-button"
        disabled={pending}
        onClick={() => void calculate()}
      >
        {pending ? "Calculating route…" : "Show my planned route"}
      </button>
      {planned ? (
        <DrivingJourney
          route={planned.route}
          destination={{
            latitude: planned.destination.latitude,
            longitude: planned.destination.longitude,
          }}
          label={planned.destination.label}
          {...(planned.basis.kind === "SCHEDULED"
            ? { departureAt: Date.parse(planned.basis.departureAt) }
            : {})}
          presentation="metrics"
        />
      ) : null}
      {planned?.basis.kind === "IMMEDIATE" ? (
        <p className="ride-state">Estimated from your saved start point, not your live position.</p>
      ) : null}
      {message ? (
        <p className="ride-state" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}
