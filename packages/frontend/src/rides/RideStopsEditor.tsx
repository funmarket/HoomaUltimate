import type { RidePrivateLocation, RideStop } from "@hooma/contracts/rides";
import { RIDE_MAX_WAYPOINTS } from "@hooma/contracts/rides";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";

/** One declared stop while the driver edits it. A Place stop keeps its Place; a custom stop carries its own point. */
export interface RideStopDraft {
  readonly key: string;
  readonly sequence: number;
  readonly placeId: string | null;
  readonly areaLabel: string;
  readonly location: RidePrivateLocation | null;
}

let draftCounter = 0;
const nextKey = () => `stop-${++draftCounter}`;

export function emptyStopDraft(sequence = 0): RideStopDraft {
  return { key: nextKey(), sequence, placeId: null, areaLabel: "", location: null };
}

/** Owner stops come back with their exact points, so an edit resubmits them unchanged. */
export function stopDraftsFromStops(stops: readonly RideStop[]): RideStopDraft[] {
  return stops.map((stop) => ({
    key: nextKey(),
    sequence: stop.sequence,
    placeId: stop.placeId,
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

export function RideStopsEditor({
  stops,
  onChange,
}: {
  readonly stops: readonly RideStopDraft[];
  readonly onChange: (stops: RideStopDraft[]) => void;
}) {
  const update = (index: number, patch: Partial<RideStopDraft>) =>
    onChange(stops.map((stop, at) => (at === index ? { ...stop, ...patch } : stop)));
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= stops.length) return;
    const next = [...stops];
    [next[index], next[target]] = [next[target]!, next[index]!];
    onChange(next.map((stop, sequence) => ({ ...stop, sequence })));
  };
  return (
    <section className="ride-form-section ride-stops">
      <p className="eyebrow">STOPS ALONG THE WAY</p>
      <small>
        Optional. Passengers see the stop names publicly; exact points are shared only with accepted
        passengers. Once a seat is requested you can add stops but not change them.
      </small>
      <ol className="ride-stops__list">
        {stops.map((stop, index) => (
          <li key={stop.key} className="ride-stops__item">
            <label className="ride-field">
              <span>Stop {index + 1} area</span>
              <input
                className="hooma-field"
                value={stop.areaLabel}
                maxLength={120}
                required
                readOnly={stop.placeId !== null}
                onChange={(event) => update(index, { areaLabel: event.target.value })}
              />
            </label>
            {stop.placeId === null ? (
              <RidePrivateLocationSelector
                title={`Stop ${index + 1} point`}
                localOnly
                value={stop.location}
                onChange={(location) => update(index, { location })}
              />
            ) : null}
            <div className="ride-actions">
              <button
                type="button"
                className="ride-button"
                onClick={() => move(index, -1)}
                disabled={index === 0}
                aria-label={`Move stop ${index + 1} up`}
              >
                Up
              </button>
              <button
                type="button"
                className="ride-button"
                onClick={() => move(index, 1)}
                disabled={index === stops.length - 1}
                aria-label={`Move stop ${index + 1} down`}
              >
                Down
              </button>
              <button
                type="button"
                className="ride-button"
                onClick={() => onChange(stops.filter((_, at) => at !== index))}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ol>
      {stops.length < RIDE_MAX_WAYPOINTS ? (
        <button
          type="button"
          className="ride-button"
          onClick={() =>
            onChange([
              ...stops,
              emptyStopDraft(Math.max(-1, ...stops.map((stop) => stop.sequence)) + 1),
            ])
          }
        >
          Add a stop
        </button>
      ) : (
        <small>You can declare up to {RIDE_MAX_WAYPOINTS} stops.</small>
      )}
    </section>
  );
}
