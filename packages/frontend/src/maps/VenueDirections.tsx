import { useEffect, useRef, useState } from "react";
import type {
  DirectionsVenue,
  DrivingRoute,
  DrivingDirectionsResult,
} from "@hooma/contracts/geolocation";
import { useHoomaFrontend } from "../context";
import { DeferredOsmRasterMap } from "./DeferredOsmRasterMap";
import { DrivingJourney } from "./DrivingJourney";
import { createBrowserDeviceLocation } from "./device/browser-device-location";
import { createDeviceLocationSession } from "./device/device-location-session";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";

type VenueDirectionsProps = {
  readonly summary: string;
  readonly load: (signal: AbortSignal) => Promise<DirectionsVenue | null>;
  readonly routeFrom: (
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ) => Promise<DrivingDirectionsResult>;
  readonly tileFree?: boolean;
  readonly externalHref?: (venue: DirectionsVenue) => string;
};

export function VenueDirections(props: VenueDirectionsProps) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="osm-event-directions"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="hooma-outline-control hooma-action">{props.summary}</summary>
      {open ? <VenueDirectionsPanel {...props} /> : null}
    </details>
  );
}

function VenueDirectionsPanel({ load, routeFrom, tileFree, externalHref }: VenueDirectionsProps) {
  const { protectedError } = useHoomaFrontend();
  const [venue, setVenue] = useState<DirectionsVenue | null>();
  const [route, setRoute] = useState<DrivingRoute | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setVenue(undefined);
    setRoute(null);
    setError("");
    setPending(false);
    void load(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setVenue(result);
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) {
          setVenue(null);
          setError(protectedError(reason, "Unable to load this venue map."));
        }
      },
    );
    return () => {
      controller.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [load, protectedError]);

  useEffect(() => {
    if (!route) return;
    const timeout = window.setTimeout(() => setRoute(null), 5 * 60_000);
    return () => window.clearTimeout(timeout);
  }, [route]);

  async function calculate() {
    if (!venue?.routingAvailable || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const device = createDeviceLocationSession(createBrowserDeviceLocation());
    setPending(true);
    setError("");
    setRoute(null);

    try {
      const position = await device.acquire(
        { freshness: "FRESH_REQUIRED", highAccuracy: true, maximumAgeMs: 0, timeoutMs: 10_000 },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!position.ok) {
        setError(
          position.reason === "PERMISSION_DENIED"
            ? "Location access is denied. You can still view the venue."
            : "Unable to read your location for directions. You can still view the venue.",
        );
        return;
      }

      const result = await routeFrom(position.location.coordinates, controller.signal);
      if (controller.signal.aborted) return;
      if (result.ok) setRoute(result.route);
      else {
        setError(
          result.reason === "NO_ROUTE"
            ? "No driving route found."
            : "Driving directions are unavailable.",
        );
      }
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(protectedError(reason, "Driving directions are unavailable."));
    } finally {
      device.dispose();
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  if (venue === undefined) return <p role="status">Loading venue map…</p>;
  if (!venue) return <p role={error ? "alert" : undefined}>{error || "Venue map unavailable."}</p>;

  return (
    <div className="osm-event-directions__body">
      <p>{venue.address || venue.label}</p>
      {externalHref ? (
        <a
          className="hooma-outline-control hooma-action"
          href={externalHref(venue)}
          target="_blank"
          rel="noreferrer"
        >
          Open venue in OpenStreetMap
        </a>
      ) : tileFree && !route ? (
        <p>Meeting-point preview without background tiles.</p>
      ) : null}
      {route ? (
        <DrivingJourney
          route={route}
          destination={venue.coordinates}
          label={venue.label}
          presentation="lite"
        />
      ) : (
        <DeferredOsmRasterMap
          {...venue.coordinates}
          label={venue.label}
          tileFree={tileFree === true}
          failureFallback={
            tileFree ? <p className="osm-map-message">Meeting-point map unavailable.</p> : undefined
          }
        />
      )}
      {venue.routingAvailable ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={pending}
          onClick={() => void calculate()}
        >
          {pending ? "Calculating directions…" : "Use my location for driving directions"}
        </button>
      ) : (
        <p>Driving directions are currently unavailable.</p>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
