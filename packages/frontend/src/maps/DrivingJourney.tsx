import type { DrivingRoute } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { DeferredOsmRasterMap } from "./DeferredOsmRasterMap";

export function DrivingJourney({
  route,
  destination,
  label,
}: {
  readonly route: DrivingRoute;
  readonly destination: GeographicCoordinates;
  readonly label: string;
}) {
  const arrival = new Date(route.calculatedAt + route.durationSeconds * 1000);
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
            <dt>Estimated arrival if leaving at calculation time</dt>
            <dd>{arrival.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</dd>
          </div>
        ) : null}
      </dl>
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
