import type { DrivingRoute } from "@hooma/contracts/geolocation";
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface OsmRasterMapProps {
  readonly latitude: number;
  readonly longitude: number;
  readonly label: string;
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
    if (!node || visible) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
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
  }, [visible]);

  return (
    <section className="osm-map-section" aria-label={`Map of ${props.label}`}>
      <div className="osm-map-frame" ref={host}>
        {failed ? (
          (props.failureFallback ?? (
            <p className="osm-map-message">
              Interactive map unavailable. Use View on map for directions.
            </p>
          ))
        ) : Map ? (
          <Map {...props} />
        ) : (
          <div className="osm-map-skeleton" aria-label="Loading map" />
        )}
      </div>
    </section>
  );
}
