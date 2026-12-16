import type { useNearbyDevicePosition } from "./useNearbyDevicePosition";

export const NEARBY_RADIUS_KM = 25;

/** The shared "use my location / clear" control for nearby discovery lists. */
export function NearbyLocationControl({
  nearby,
  noun,
}: {
  readonly nearby: ReturnType<typeof useNearbyDevicePosition>;
  readonly noun: string;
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
          ? "Finding your location…"
          : nearby.point
            ? "Clear nearby filter"
            : "Use my current location"}
      </button>
      {nearby.point ? (
        <p role="status">
          Showing {noun} within {NEARBY_RADIUS_KM} km, closest first.
        </p>
      ) : null}
      {nearby.error ? <p role="alert">{nearby.error}</p> : null}
    </>
  );
}
