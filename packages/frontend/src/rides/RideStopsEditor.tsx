import type { RidePrivateLocation, RideStop } from "@hooma/contracts/rides";
import { RIDE_MAX_WAYPOINTS } from "@hooma/contracts/rides";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { PublicAreaField, type AreaSpot } from "./PublicAreaField";

/** One declared stop while the driver edits it. A Place stop keeps its Place; a custom stop carries its own point. */
export interface RideStopDraft extends AreaSpot {
  readonly key: string;
  readonly sequence: number;
  readonly placeId: string | null;
}

let draftCounter = 0;
const nextKey = () => `stop-${++draftCounter}`;

export function emptyStopDraft(sequence = 0): RideStopDraft {
  return {
    key: nextKey(),
    sequence,
    placeId: null,
    addressText: "",
    areaLabel: "",
    location: null,
  };
}

/** Owner stops come back with their exact points, so an edit resubmits them unchanged. */
export function stopDraftsFromStops(stops: readonly RideStop[]): RideStopDraft[] {
  return stops.map((stop) => ({
    key: nextKey(),
    sequence: stop.sequence,
    placeId: stop.placeId,
    addressText: stop.areaLabel,
    areaLabel: stop.areaLabel,
    location:
      stop.placeId === null && stop.latitude !== null && stop.longitude !== null
        ? { label: stop.areaLabel, latitude: stop.latitude, longitude: stop.longitude }
        : null,
  }));
}

/** Order is the journey order; coordinates are only sent for a custom stop that has a point. */
export function waypointInputsFromDrafts(drafts: readonly RideStopDraft[]) {
  return drafts.map((stop) => ({
    sequence: stop.sequence,
    placeId: stop.placeId,
    areaLabel: stop.areaLabel.trim(),
    ...(stop.placeId === null && stop.location
      ? { latitude: stop.location.latitude, longitude: stop.location.longitude }
      : {}),
  }));
}

const lastPoint = (stops: readonly RideStopDraft[]) =>
  stops.reduce<RidePrivateLocation | null>((found, { location }) => location ?? found, null);

export function RideStopsEditor({
  stops,
  near,
  onChange,
}: {
  readonly stops: readonly RideStopDraft[];
  /** A known point of the Ride. A stop without its own opens its map at the last one before it, or here. */
  readonly near?: GeographicCoordinates | null | undefined;
  /** Applied to the stops as they are then: an address found later must not undo a newer change. */
  readonly onChange: (change: (stops: readonly RideStopDraft[]) => RideStopDraft[]) => void;
}) {
  const update = (key: string, patch: Partial<RideStopDraft>) =>
    onChange((current) => current.map((stop) => (stop.key === key ? { ...stop, ...patch } : stop)));
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= stops.length) return;
    onChange((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next.map((stop, sequence) => ({ ...stop, sequence }));
    });
  };
  return (
    <section className="ride-group">
      <h2 className="ride-heading">Stops along the way</h2>
      <small>
        Optional. Passengers see the stop names publicly; exact points are shared only with accepted
        passengers. Once a seat is requested you can add stops but not change them.
      </small>
      <ol className="ride-stops">
        {stops.map((stop, index) => (
          <li key={stop.key}>
            <div className="ride-stops__head">
              <strong>Stop {index + 1}</strong>
              <button
                type="button"
                className="ride-icon-action"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label={`Move stop ${index + 1} up`}
              >
                <ArrowUp aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ride-icon-action"
                onClick={() => move(index, 1)}
                disabled={index === stops.length - 1}
                aria-label={`Move stop ${index + 1} down`}
              >
                <ArrowDown aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ride-icon-action"
                onClick={() => onChange((current) => current.filter(({ key }) => key !== stop.key))}
                aria-label={`Remove stop ${index + 1}`}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            {stop.placeId === null ? (
              <PublicAreaField
                label={`Stop ${index + 1} area`}
                spot={stop}
                near={lastPoint(stops.slice(0, index)) ?? near}
                maxLength={120}
                hint="Passengers see the text you type. Choose an address or a MAP point to add the exact spot."
                onChange={(change) => update(stop.key, change)}
              />
            ) : (
              <p>{stop.areaLabel}</p>
            )}
          </li>
        ))}
      </ol>
      {stops.length < RIDE_MAX_WAYPOINTS ? (
        <button
          type="button"
          className="ride-button"
          onClick={() =>
            onChange((current) => [
              ...current,
              emptyStopDraft(Math.max(-1, ...current.map((stop) => stop.sequence)) + 1),
            ])
          }
        >
          <Plus aria-hidden="true" />
          Add a stop
        </button>
      ) : (
        <small>You can declare up to {RIDE_MAX_WAYPOINTS} stops.</small>
      )}
    </section>
  );
}
