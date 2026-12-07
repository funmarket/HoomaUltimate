import { useState } from "react";
import type { DrivingRoute } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { DeferredOsmRasterMap } from "./DeferredOsmRasterMap";

export function DrivingJourney({
  route,
  destination,
  label,
  departureAt,
  presentation = "full",
}: {
  readonly route: DrivingRoute;
  readonly destination: GeographicCoordinates;
  readonly label: string;
  /** Milliseconds since Unix epoch supplied by the owning journey workflow. */
  readonly departureAt?: number;
  readonly presentation?: "full" | "lite";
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
            <dd>{arrival.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</dd>
          </div>
        ) : null}
      </dl>
      {presentation === "full" ? (
        <JourneyRouteMap route={route} destination={destination} label={label} />
      ) : (
        <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
          <summary className="hooma-outline-control hooma-action">View driving route</summary>
          {expanded ? (
            <JourneyRouteMap route={route} destination={destination} label={label} />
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
}: {
  readonly route: DrivingRoute;
  readonly destination: GeographicCoordinates;
  readonly label: string;
}) {
  return (
    <>
      <p>
        Route preview without a background map.{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap contributors
        </a>
      </p>
      <DeferredOsmRasterMap
        {...destination}
        label={label}
        routeGeometry={route.geometry}
        failureFallback={
          <p className="osm-map-message">
            Route map unavailable. The driving estimates are shown above.
          </p>
        }
      />
    </>
  );
}
