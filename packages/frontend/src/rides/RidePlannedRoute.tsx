import { useEffect, useMemo, useRef, useState } from "react";
import type { DirectionsVenue, DrivingRoute } from "@hooma/contracts/geolocation";
import type { RideDepartureBasis } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { DrivingJourney } from "../maps/DrivingJourney";
import { createRideApi } from "./api";

type Planned = {
  readonly route: DrivingRoute;
  readonly basis: RideDepartureBasis;
  readonly venue: DirectionsVenue;
};

/**
 * The Offer owner's own planned route, saved origin to the public destination, through the shared
 * journey (always drawn without background tiles). The arrival time is based on the Offer's own
 * scheduled departure when it is still ahead, never on the moment of calculation; otherwise the
 * journey says it is estimated from now. Nothing is shown when no provider or route is available.
 */
export function RidePlannedRoute({ offerId }: { readonly offerId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [offerId],
  );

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
      const venue = await api.directionsVenue({ kind: "offer", id: offerId }, controller.signal);
      if (controller.signal.aborted) return;
      if (!venue) {
        setMessage("A planned route is currently unavailable.");
        return;
      }
      setPlanned({ route: result.route, basis: result.departureBasis, venue });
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
    <div className="ride-planned-route">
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
          destination={planned.venue.coordinates}
          label={planned.venue.label}
          {...(planned.basis.kind === "SCHEDULED"
            ? { departureAt: Date.parse(planned.basis.departureAt) }
            : {})}
          presentation="lite"
        />
      ) : null}
      {message ? <p role="alert">{message}</p> : null}
    </div>
  );
}
