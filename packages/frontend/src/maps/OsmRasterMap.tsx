import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { OsmRasterMapProps } from "./DeferredOsmRasterMap";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export function OsmRasterMap({ latitude, longitude, label }: OsmRasterMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<MapLibreMap | null>(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        style: osmRasterStyle,
        center: [longitude, latitude],
        zoom: 14,
        minZoom: 0,
        maxZoom: 19,
        attributionControl: { compact: false },
        cooperativeGestures: true,
        scrollZoom: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      setMapError(true);
      return;
    }
    mapInstance.current = map;
    map.keyboard.disableRotation();
    map.touchZoomRotate.disableRotation();
    map.on("error", (event) => {
      if ("tile" in event) return;
      if (mapInstance.current === map) {
        mapInstance.current = null;
        map.remove();
        setMapError(true);
      }
    });

    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "osm-map-marker";
    marker.setAttribute("aria-label", label);
    marker.title = label;
    new Marker({ element: marker, anchor: "bottom" }).setLngLat([longitude, latitude]).addTo(map);

    return () => {
      if (mapInstance.current === map) map.remove();
      mapInstance.current = null;
    };
  }, [latitude, longitude, label]);

  if (mapError) {
    return (
      <p className="osm-map-message">
        Interactive map unavailable. Use View on map for directions.
      </p>
    );
  }

  return (
    <div className="osm-map-canvas-wrap">
      <div
        className="osm-map-canvas"
        ref={container}
        role="region"
        aria-label={`Map showing ${label}`}
      />
      <div className="osm-map-controls" aria-label="Map zoom controls">
        <button type="button" aria-label="Zoom in" onClick={() => mapInstance.current?.zoomIn()}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => mapInstance.current?.zoomOut()}>
          −
        </button>
      </div>
    </div>
  );
}
