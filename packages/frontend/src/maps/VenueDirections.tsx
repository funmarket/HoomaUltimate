import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  DirectionsVenue,
  DrivingRoute,
  DrivingDirectionsResult,
} from "@hooma/contracts/geolocation";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { DeferredOsmRasterMap } from "./DeferredOsmRasterMap";
import { DrivingJourney } from "./DrivingJourney";
import { createDeviceLocation } from "./device/create-device-location";
import { createDeviceLocationSession } from "./device/device-location-session";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";

export type VenueDirectionsLabels = {
  readonly loadError: string;
  readonly denied: string;
  readonly locateError: string;
  readonly noRoute: string;
  readonly unavailable: string;
  readonly loading: string;
  readonly mapUnavailable: string;
  readonly openExternal: string;
  readonly calculating: string;
  readonly calculate: string;
};
type VenueDirectionsProps = {
  readonly summary: ReactNode;
  readonly labels?: VenueDirectionsLabels | undefined;
  readonly summaryClassName?: string | undefined;
  readonly load: (signal: AbortSignal) => Promise<DirectionsVenue | null>;
  readonly routeFrom: (
    origin: GeographicCoordinates,
    signal: AbortSignal,
  ) => Promise<DrivingDirectionsResult>;
  readonly markerSrc?: string | undefined;
  readonly revalidateWhileOpen?: boolean;
  /** The caller already shows this venue's map; the panel then draws a map only for a calculated route. */
  readonly previewShown?: boolean;
  readonly onAccessLost?: () => void;
  /** The caller's own map draws the route: the panel then shows no map at all. */
  readonly onRoute?: ((geometry: DrivingRoute["geometry"] | null) => void) | undefined;
  readonly externalHref?: (venue: DirectionsVenue) => string;
};

export function VenueDirections(props: VenueDirectionsProps) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="osm-event-directions"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className={props.summaryClassName ?? "hooma-outline-control hooma-action"}>
        {props.summary}
      </summary>
      {open ? <VenueDirectionsPanel {...props} /> : null}
    </details>
  );
}

function VenueDirectionsPanel({
  load,
  routeFrom,
  markerSrc,
  externalHref,
  revalidateWhileOpen,
  previewShown,
  onAccessLost,
  onRoute,
  labels,
}: VenueDirectionsProps) {
  const { protectedError } = useHoomaFrontend();
  const [venue, setVenue] = useState<DirectionsVenue | null>();
  const [route, setRoute] = useState<DrivingRoute | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  // The latest callback without making it an effect dependency: a parent re-render with a new inline
  // callback must not restart loading or cancel a valid calculation.
  const accessLost = useRef(onAccessLost);
  accessLost.current = onAccessLost;

  useEffect(() => {
    const lifetime = new AbortController();
    let current: DirectionsVenue | null | undefined;
    let loading = false;
    setVenue(undefined);
    setRoute(null);
    setError("");
    setPending(false);

    function publish(next: DirectionsVenue | null) {
      if (
        !next ||
        !current ||
        next.coordinates.latitude !== current.coordinates.latitude ||
        next.coordinates.longitude !== current.coordinates.longitude ||
        next.label !== current.label ||
        next.address !== current.address ||
        next.routingAvailable !== current.routingAvailable
      ) {
        request.current?.abort();
        request.current = null;
        setPending(false);
        setRoute(null);
        setError("");
      }
      current = next;
      setVenue(next);
    }

    async function refresh() {
      if (loading || lifetime.signal.aborted) return;
      loading = true;
      try {
        const signal = revalidateWhileOpen
          ? AbortSignal.any([lifetime.signal, AbortSignal.timeout(10_000)])
          : lifetime.signal;
        const next = await load(signal);
        if (!lifetime.signal.aborted) publish(signal.aborted ? null : next);
      } catch (reason) {
        if (lifetime.signal.aborted) return;
        publish(null);
        if (isAccessLost(reason)) accessLost.current?.();
        setError(protectedError(reason, labels?.loadError ?? "Unable to load this venue map."));
      } finally {
        loading = false;
      }
    }

    const onFocus = () => void refresh();
    const timer = revalidateWhileOpen
      ? window.setInterval(() => {
          if (!document.hidden) void refresh();
        }, 30_000)
      : undefined;
    if (revalidateWhileOpen) window.addEventListener("focus", onFocus);
    void refresh();
    return () => {
      lifetime.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      request.current?.abort();
      request.current = null;
    };
  }, [load, protectedError, revalidateWhileOpen]);

  useEffect(() => {
    if (!route || !onRoute) return;
    onRoute(route.geometry);
    return () => onRoute(null);
  }, [route, onRoute]);

  useEffect(() => {
    if (!route) return;
    const timeout = window.setTimeout(() => setRoute(null), 5 * 60_000);
    return () => window.clearTimeout(timeout);
  }, [route]);

  async function calculate() {
    if (!venue?.routingAvailable || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const device = createDeviceLocationSession(createDeviceLocation());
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
            ? (labels?.denied ?? "Location access is denied. You can still view the venue.")
            : (labels?.locateError ??
                "Unable to read your location for directions. You can still view the venue."),
        );
        return;
      }

      const result = await routeFrom(position.location.coordinates, controller.signal);
      if (controller.signal.aborted) return;
      if (result.ok) setRoute(result.route);
      else {
        setError(
          result.reason === "NO_ROUTE"
            ? (labels?.noRoute ?? "No driving route found.")
            : (labels?.unavailable ?? "Driving directions are unavailable."),
        );
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        if (isAccessLost(reason)) {
          setVenue(null);
          accessLost.current?.();
        }
        setError(
          protectedError(reason, labels?.unavailable ?? "Driving directions are unavailable."),
        );
      }
    } finally {
      device.dispose();
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setPending(false);
      }
    }
  }

  if (venue === undefined) return <p role="status">{labels?.loading ?? "Loading venue map…"}</p>;
  if (!venue)
    return (
      <p role={error ? "alert" : undefined}>
        {error || labels?.mapUnavailable || "Venue map unavailable."}
      </p>
    );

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
          {labels?.openExternal ?? "Open venue in OpenStreetMap"}
        </a>
      ) : null}
      {route ? (
        <DrivingJourney
          route={route}
          destination={venue.coordinates}
          label={venue.label}
          // The member asked for this route, so it takes the place of the venue map. Where a page
          // already shows a map of its own, the route stays folded.
          presentation={onRoute ? "metrics" : previewShown ? "lite" : "full"}
        />
      ) : previewShown || onRoute ? null : (
        <DeferredOsmRasterMap
          {...venue.coordinates}
          label={venue.label}
          markerSrc={markerSrc}
          failureFallback={
            externalHref ? undefined : (
              <p className="osm-map-message">
                {labels?.mapUnavailable ?? "Meeting-point map unavailable."}
              </p>
            )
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
          {pending
            ? (labels?.calculating ?? "Calculating directions…")
            : (labels?.calculate ?? "Use my location for driving directions")}
        </button>
      ) : (
        <p>{labels?.unavailable ?? "Driving directions are currently unavailable."}</p>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}

function isAccessLost(reason: unknown): boolean {
  return reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status);
}
