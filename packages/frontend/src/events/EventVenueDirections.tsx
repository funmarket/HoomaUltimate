import { useEffect, useRef, useState } from "react";
import type { EventDirectionsVenue } from "@hooma/contracts/events";
import type { DrivingRoute } from "@hooma/contracts/geolocation";
import { useHoomaFrontend } from "../context";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";
import { DrivingJourney } from "../maps/DrivingJourney";
import { createBrowserDeviceLocation } from "../maps/device/browser-device-location";
import { createDeviceLocationSession } from "../maps/device/device-location-session";
import { openStreetMapHref } from "../places/place-map-location";
import { useEventApi } from "./useEventApi";

export function EventVenueDirections({ eventId }: { readonly eventId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="osm-event-directions"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="hooma-outline-control hooma-action">Venue map and directions</summary>
      {open ? <EventDirectionsPanel key={eventId} eventId={eventId} /> : null}
    </details>
  );
}

function EventDirectionsPanel({ eventId }: { readonly eventId: string }) {
  const api = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [venue, setVenue] = useState<EventDirectionsVenue | null>();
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
    void api.directionsVenue(eventId, controller.signal).then(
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
  }, [api, eventId, protectedError]);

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

      const result = await api.drivingDirections(
        eventId,
        position.location.coordinates,
        controller.signal,
      );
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
      <a
        className="hooma-outline-control hooma-action"
        href={openStreetMapHref({
          ...venue.coordinates,
          address: venue.address,
          city: null,
          houma: null,
        })}
        target="_blank"
        rel="noreferrer"
      >
        Open venue in OpenStreetMap
      </a>
      {route ? (
        <DrivingJourney
          route={route}
          destination={venue.coordinates}
          label={venue.label}
          presentation="lite"
        />
      ) : (
        <DeferredOsmRasterMap {...venue.coordinates} label={venue.label} />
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
