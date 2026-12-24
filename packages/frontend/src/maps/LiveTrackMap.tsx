import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { OsmCredit } from "./OsmCredit";

export interface LiveTrackMapProps {
  readonly label: string;
  /** One list of points for each unbroken part of the track: start a new one after a pause or gap. */
  readonly segments: readonly (readonly GeographicCoordinates[])[];
  readonly current?:
    { readonly coordinates: GeographicCoordinates; readonly accuracyMeters: number } | undefined;
  /** Keep the map centred on `current`. Panning by hand asks to turn this off. */
  readonly follow: boolean;
  readonly onFollowChange?: ((follow: boolean) => void) | undefined;
  /** Marks the last point as the finish. */
  readonly finished?: boolean | undefined;
  /** Shown until there is a position. */
  readonly waiting?: ReactNode;
  readonly failureFallback?: ReactNode;
}

/** A street map of a track being recorded. The map library loads only once there is a position. */
export function LiveTrackMap(props: LiveTrackMapProps) {
  const located = Boolean(props.current) || props.segments.some((part) => part.length > 0);
  const [Canvas, setCanvas] = useState<ComponentType<LiveTrackMapProps> | null>(null);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  // A map already on screen stays when the signal drops; a new one needs a connection.
  const shown = useRef(false);
  const offline = !online && !shown.current;
  if (located && Canvas && !offline) shown.current = true;

  useEffect(() => {
    const changed = () => {
      setOnline(navigator.onLine !== false);
      setFailed(false);
    };
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    return () => {
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
    };
  }, []);

  useEffect(() => {
    if (!located || Canvas || offline || failed) return;
    let active = true;
    void import("./LiveTrackMapCanvas")
      .then((module) => {
        if (active) setCanvas(() => module.LiveTrackMapCanvas);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [located, Canvas, offline, failed]);

  return (
    <section className="osm-map-section osm-live-track" aria-label={props.label}>
      {failed || offline ? (
        (props.failureFallback ?? <p className="osm-map-message">Interactive map unavailable.</p>)
      ) : located && Canvas ? (
        <Canvas {...props} />
      ) : (
        <div className="osm-map-message">{props.waiting}</div>
      )}
      {!failed && !offline && located && Canvas ? <OsmCredit /> : null}
    </section>
  );
}
