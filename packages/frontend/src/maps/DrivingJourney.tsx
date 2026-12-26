import { useState } from "react";
import type { DrivingRoute } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { DeferredOsmRasterMap, type JourneyPoint } from "./DeferredOsmRasterMap";
import { formatArrival } from "../time/arrival-time";

export function DrivingJourney({
  route,
  destination,
  label,
  departureAt,
  presentation = "full",
  points,
}: {
  readonly route: DrivingRoute;
  readonly destination: GeographicCoordinates;
  readonly label: string;
  /** Milliseconds since Unix epoch supplied by the owning journey workflow. */
  readonly departureAt?: number;
  /** "metrics" leaves the drawing to the map the page already shows. */
  readonly presentation?: "full" | "lite" | "metrics";
  /** The start and stops the route passes, when the viewer may see them. */
  readonly points?: readonly JourneyPoint[] | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const arrival = new Date((departureAt ?? route.calculatedAt) + route.durationSeconds * 1000);
  const distance =
    route.distanceMeters < 1000
      ? `${Math.round(route.distanceMeters)} m`
      : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(route.distanceMeters / 1000)} km`;
  return (
    <>
      <dl className="osm-journey-metrics">
        <div>
          <dt>Road distance</dt>
          <dd>{distance}</dd>
        </div>
        <div>
          <dt>Estimated drive time</dt>
          <dd>{Math.ceil(route.durationSeconds / 60)} min</dd>
        </div>
        {Number.isFinite(arrival.valueOf()) ? (
          <div>
            <dt>
              {departureAt === undefined
                ? "Estimated arrival if leaving at calculation time"
                : "Estimated arrival from the selected departure"}
            </dt>
            <dd>{formatArrival(arrival)}</dd>
          </div>
        ) : null}
      </dl>
      <p className="osm-credit">
        Route by{" "}
        <a href="https://openrouteservice.org" target="_blank" rel="noreferrer">
          © openrouteservice.org by HeiGIT
        </a>
        . Map data © OpenStreetMap contributors.
      </p>
      {presentation === "metrics" ? null : presentation === "full" ? (
        <JourneyRouteMap route={route} destination={destination} label={label} points={points} />
      ) : (
        <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
          <summary className="hooma-outline-control hooma-action">View driving route</summary>
          {expanded ? (
            <JourneyRouteMap
              route={route}
              destination={destination}
              label={label}
              points={points}
            />
          ) : null}
        </details>
      )}
    </>
  );
}

function JourneyRouteMap({
  route,
  destination,
  label,
  points,
}: {
  readonly route: DrivingRoute;
  readonly destination: GeographicCoordinates;
  readonly label: string;
  readonly points: readonly JourneyPoint[] | undefined;
}) {
  return (
    <DeferredOsmRasterMap
      {...destination}
      label={label}
      routeGeometry={route.geometry}
      journeyPoints={points}
      failureFallback={
        <p className="osm-map-message">
          Route map unavailable. The driving estimates are shown above.
        </p>
      }
    />
  );
}
