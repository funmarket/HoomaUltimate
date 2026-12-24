import type { useNearbyDevicePosition } from "./useNearbyDevicePosition";

export const NEARBY_RADIUS_KM = 25;

/** The shared "use my location / clear" control for nearby discovery lists. */
export function NearbyLocationControl({
  nearby,
  noun,
  labels,
}: {
  readonly nearby: ReturnType<typeof useNearbyDevicePosition>;
  readonly noun: string;
  readonly labels?: {
    readonly finding: string;
    readonly clear: string;
    readonly locate: string;
    readonly showing: string;
    readonly error: string;
  };
}) {
  return (
    <>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        disabled={nearby.pending}
        onClick={() => {
          if (nearby.point) nearby.clear();
          else void nearby.locate();
        }}
      >
        {nearby.pending
          ? (labels?.finding ?? "Finding your location…")
          : nearby.point
            ? (labels?.clear ?? "Clear nearby filter")
            : (labels?.locate ?? "Use my current location")}
      </button>
      {nearby.point ? (
        <p role="status">
          {labels?.showing ?? (
            <>
              Showing {noun} within {NEARBY_RADIUS_KM} km, closest first.
            </>
          )}
        </p>
      ) : null}
      {nearby.error ? <p role="alert">{labels?.error ?? nearby.error}</p> : null}
    </>
  );
}
