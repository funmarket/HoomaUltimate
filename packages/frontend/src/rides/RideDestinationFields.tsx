import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { PublicEvent } from "@hooma/contracts/events";
import type { RideContext, RideDestinationInput } from "@hooma/contracts/rides";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { createEventApi } from "../events/api";
import { createPlayApi } from "../events/play-api";
import { createPlacesApi } from "../places/api";
import { createRideApi } from "./api";
import type { DestinationFormState } from "./ride-view-model";

const OsmLocationPicker = lazy(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

export function RideDestinationFields({
  context,
  destination,
  onChange,
}: {
  readonly context?: RideContext;
  readonly destination: DestinationFormState;
  readonly onChange: (destination: DestinationFormState) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const eventApi = useMemo(() => createEventApi(transport), [transport]);
  const playApi = useMemo(() => createPlayApi(transport), [transport]);
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const eventDestinationEnabled = context !== "GENERAL";

  useEffect(() => {
    if (destination.type !== "EVENT" || !eventDestinationEnabled) {
      setEventsLoading(false);
      return;
    }
    let active = true;
    setEventsLoading(true);
    void Promise.all([playApi.openMatches(), eventApi.publicWatch()])
      .then(([playEvents, watchEvents]) => {
        if (!active) return;
        setEvents([...playEvents.items, ...watchEvents.items]);
      })
      .catch(() => {
        if (!active) return;
        setEvents([]);
      })
      .finally(() => {
        if (active) setEventsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [destination.type, eventApi, eventDestinationEnabled, playApi]);

  useEffect(() => {
    if (destination.type !== "PLACE") {
      setPlacesLoading(false);
      return;
    }
    let active = true;
    setPlacesLoading(true);
    void placesApi
      .list()
      .then((placeItems) => {
        if (!active) return;
        setPlaces(placeItems);
      })
      .catch(() => {
        if (!active) return;
        setPlaces([]);
      })
      .finally(() => {
        if (active) setPlacesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [destination.type, placesApi]);

  function setType(type: RideDestinationInput["type"]) {
    setPickerOpen(false);
    onChange({ type, eventId: "", placeId: "", customDestinationLabel: "" });
  }

  useEffect(() => {
    if (destination.type === "EVENT" && !eventDestinationEnabled) {
      setType("CUSTOM");
    }
  }, [destination.type, eventDestinationEnabled]);

  return (
    <div className="ride-form__destination">
      <label className="ride-field">
        <span>Destination type</span>
        <select
          value={destination.type}
          onChange={(event) => setType(event.target.value as RideDestinationInput["type"])}
        >
          <option value="CUSTOM">Custom destination</option>
          {eventDestinationEnabled ? <option value="EVENT">Published event</option> : null}
          <option value="PLACE">Approved place</option>
        </select>
      </label>

      {destination.type === "EVENT" && eventDestinationEnabled ? (
        <label className="ride-field">
          <span>Published event</span>
          <select
            value={destination.eventId}
            onChange={(event) => onChange({ ...destination, eventId: event.target.value })}
            required
          >
            <option value="">
              {eventsLoading ? "Loading events..." : "Choose a published event"}
            </option>
            {events.map((eventItem) => (
              <option key={eventItem.id} value={eventItem.id}>
                {eventLabel(eventItem)}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {destination.type === "PLACE" ? (
        <label className="ride-field">
          <span>Approved place</span>
          <select
            value={destination.placeId}
            onChange={(event) => onChange({ ...destination, placeId: event.target.value })}
            required
          >
            <option value="">
              {placesLoading ? "Loading places..." : "Choose an approved place"}
            </option>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {placeLabel(place)}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {destination.type === "CUSTOM" ? (
        <div>
          <label className="ride-field">
            <span>Destination address or place</span>
            <input
              value={destination.customDestinationLabel}
              onChange={(event) => {
                setPickerOpen(false);
                onChange({
                  ...destination,
                  customDestinationLabel: event.target.value,
                  customDestinationLocation: null,
                });
              }}
              placeholder="Stade Olympique, Fan Zone, derby night..."
              required
            />
          </label>
          <p>
            {destination.customDestinationLocation
              ? "Map location confirmed."
              : "Map location is optional. Choose a point to show it on the map."}
          </p>
          <p>Changing the address clears the confirmed map location. Please choose it again.</p>
          <p>
            For Ride offers, the confirmed destination is visible on the public map. Pickup and
            meeting points remain private.
          </p>
          <button type="button" className="ride-button" onClick={() => setPickerOpen(true)}>
            Choose on map
          </button>
          {pickerOpen ? (
            <Suspense fallback={<p>Loading map…</p>}>
              <OsmLocationPicker
                initial={destination.customDestinationLocation ?? null}
                initialLabel={destination.customDestinationLabel}
                prefillSearch
                searchLocations={rideApi.searchLocations}
                preserveLabelOnMove
                labelMaxLength={160}
                searchErrorMessage={(reason) =>
                  protectedError(
                    reason,
                    "Address search is unavailable. Choose a map point or use GPS.",
                  )
                }
                onCancel={() => setPickerOpen(false)}
                onConfirm={(point, label) => {
                  onChange({
                    ...destination,
                    customDestinationLabel: label,
                    customDestinationLocation: point,
                  });
                  setPickerOpen(false);
                }}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function eventLabel(eventItem: PublicEvent): string {
  const when = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(eventItem.startsAt));
  const place = eventItem.place?.name ?? eventItem.venueName ?? eventItem.address;
  return [eventItem.title, when, place].filter(Boolean).join(" - ");
}

function placeLabel(place: PublicPlaceSummary): string {
  return [place.name, place.houma, place.city].filter(Boolean).join(" - ");
}
