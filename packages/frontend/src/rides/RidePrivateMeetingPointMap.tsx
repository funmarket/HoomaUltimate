import type { RideMeetingPoint } from "@hooma/contracts/rides";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";

export function RidePrivateMeetingPointMap({
  meetingPoint,
}: {
  readonly meetingPoint: Pick<RideMeetingPoint, "label" | "latitude" | "longitude">;
}) {
  if (meetingPoint.latitude === null || meetingPoint.longitude === null) {
    return <p className="osm-map-message">Map unavailable until coordinates are shared.</p>;
  }

  return (
    <DeferredOsmRasterMap
      latitude={meetingPoint.latitude}
      longitude={meetingPoint.longitude}
      label={`Private meeting point: ${meetingPoint.label}`}
      tileFree
      failureFallback={<p className="osm-map-message">Private map is temporarily unavailable.</p>}
    />
  );
}
