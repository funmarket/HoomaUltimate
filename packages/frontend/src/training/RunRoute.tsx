import { useState } from "react";
import { LiveTrackMap } from "../maps/LiveTrackMap";
import { TrackDrawing } from "../maps/TrackDrawing";
import type { Route } from "./run-store";

/** Where a finished run went, on the streets, or drawn alone while the map cannot be reached. */
export function RouteMap({
  route,
  label,
}: {
  readonly route: Pick<Route, "segments">;
  readonly label: string;
}) {
  return (
    <LiveTrackMap
      label={label}
      segments={route.segments}
      follow={false}
      finished
      waiting="Opening the map"
      failureFallback={<TrackDrawing label={label} segments={route.segments} />}
    />
  );
}

/** The route of a run this phone still has, shown when asked for. */
export function RunRoute({ route, name }: { readonly route: Route; readonly name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="training-route">
      <button
        type="button"
        className="hooma-touch-action"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide route" : "Show route"}
      </button>
      {open ? <RouteMap label={`Route of ${name}`} route={route} /> : null}
    </div>
  );
}
