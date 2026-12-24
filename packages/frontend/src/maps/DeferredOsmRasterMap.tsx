import type { DrivingRoute } from "@hooma/contracts/geolocation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OsmCredit } from "./OsmCredit";

export interface OsmRasterMapProps {
  readonly latitude: number;
  readonly longitude: number;
  readonly label: string;
  readonly tileFree?: boolean;
  /** Governed pin artwork (under /brand). Omitted: the plain marker. */
  readonly markerSrc?: string | undefined;
  readonly failureFallback?: ReactNode;
  readonly routeGeometry?: DrivingRoute["geometry"];
}

export function DeferredOsmRasterMap(props: OsmRasterMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [Map, setMap] = useState<React.ComponentType<OsmRasterMapProps> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.at(-1);
        if (current) setVisible(current.isIntersecting);
      },
      { rootMargin: "300px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || Map || failed) return;
    let active = true;
    void import("./OsmRasterMap")
      .then((module) => {
        if (active) setMap(() => module.OsmRasterMap);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [visible, Map, failed]);

  return (
    <section className="osm-map-section" aria-label={`Map of ${props.label}`}>
      <div className="osm-map-frame" ref={host}>
        {visible && failed ? (
          (props.failureFallback ?? (
            <p className="osm-map-message">
              Interactive map unavailable. Use View on map for directions.
            </p>
          ))
        ) : visible && Map ? (
          <Map {...props} />
        ) : (
          <div
            className="osm-map-skeleton"
            aria-busy={visible}
            aria-label={visible ? "Loading map" : "Map preview"}
          />
        )}
      </div>
      {/* Route and tile-free maps request no street tiles, so they have nothing to credit. */}
      {visible && Map && !props.tileFree && !props.routeGeometry ? <OsmCredit /> : null}
    </section>
  );
}
