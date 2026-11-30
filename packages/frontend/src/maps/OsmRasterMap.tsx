import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { OsmRasterMapProps } from "./DeferredOsmRasterMap";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export function OsmRasterMap(props: OsmRasterMapProps) {
  const { latitude, longitude, label } = props;
  const container = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<MapLibreMap | null>(null);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    setMapError(false);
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
    let failedTileCount = 0;
    let loadedRasterTile = false;

    function failMap() {
      if (mapInstance.current !== map) return;
      mapInstance.current = null;
      map.remove();
      setMapError(true);
    }

    map.on("error", (event) => {
      if ("tile" in event) {
        failedTileCount += 1;
        return;
      }
      failMap();
    });
    map.on("sourcedata", (event) => {
      if (event.sourceId === "openstreetmap" && event.sourceDataType === "content") {
        loadedRasterTile = true;
      }
    });
    map.on("idle", () => {
      if (failedTileCount > 0 && !loadedRasterTile) failMap();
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
      props.failureFallback ?? (
        <p className="osm-map-message">
          Interactive map unavailable. Use View on map for directions.
        </p>
      )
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
