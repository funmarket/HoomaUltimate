import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { OsmRasterMapProps } from "./DeferredOsmRasterMap";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export function OsmRasterMap(props: OsmRasterMapProps) {
  const { latitude, longitude, label, routeGeometry } = props;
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
        // A personal route can reveal the user's origin through third-party tile URLs.
        style: routeGeometry ? { version: 8, sources: {}, layers: [] } : osmRasterStyle,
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

    if (routeGeometry) {
      const path = routeGeometry.coordinates.map(([lng, lat]): [number, number] => [lng, lat]);
      map.once("load", () => {
        if (mapInstance.current !== map) return;
        const lineColor = getComputedStyle(map.getContainer())
          .getPropertyValue("--hooma-palette-info")
          .trim();
        map.addSource("hooma-driving-route", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: path },
          },
        });
        map.addLayer({
          id: "hooma-driving-route",
          type: "line",
          source: "hooma-driving-route",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": lineColor || "#afcfe6", "line-width": 5 },
        });
        const lower: [number, number] = [longitude, latitude];
        const upper: [number, number] = [longitude, latitude];
        for (const [lng, lat] of path) {
          lower[0] = Math.min(lower[0], lng);
          lower[1] = Math.min(lower[1], lat);
          upper[0] = Math.max(upper[0], lng);
          upper[1] = Math.max(upper[1], lat);
        }
        map.fitBounds([lower, upper], { padding: 35, maxZoom: 15, duration: 0 });
      });
    }

    return () => {
      if (mapInstance.current === map) map.remove();
      mapInstance.current = null;
    };
  }, [latitude, longitude, label, routeGeometry]);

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
