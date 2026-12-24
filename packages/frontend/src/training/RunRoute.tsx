import { useState } from "react";
import { TrackDrawing } from "../maps/TrackDrawing";
import type { Route } from "./run-store";

/** The route of a run this phone still has, drawn when asked for. */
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
      {open ? <TrackDrawing label={`Route of ${name}`} segments={route.segments} /> : null}
    </div>
  );
}
