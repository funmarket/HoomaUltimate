import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { OsmRasterMapProps } from "./DeferredOsmRasterMap";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

const routeStyle = { version: 8 as const, sources: {}, layers: [] };

function routeFeature(routeGeometry: NonNullable<OsmRasterMapProps["routeGeometry"]>) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "LineString" as const,
      coordinates: routeGeometry.coordinates.map(([longitude, latitude]): [number, number] => [
        longitude,
        latitude,
      ]),
    },
  };
}

export function OsmRasterMap(props: OsmRasterMapProps) {
  const { latitude, longitude, label, routeGeometry } = props;
  const routeMode = Boolean(routeGeometry);
  const latestProps = useRef(props);
  latestProps.current = props;
  const container = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<MapLibreMap | null>(null);
  const markerInstance = useRef<Marker | null>(null);
  const markerElementInstance = useRef<HTMLButtonElement | null>(null);
  const [mapError, setMapError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!container.current) return;
    setMapError(false);
    const initial = latestProps.current;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        // A personal route can reveal the user's origin through third-party tile URLs.
        style: routeMode ? routeStyle : osmRasterStyle,
        center: [initial.longitude, initial.latitude],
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
      const marker = markerInstance.current;
      if (marker && typeof marker.remove === "function") marker.remove();
      else markerElementInstance.current?.remove();
      markerInstance.current = null;
      markerElementInstance.current = null;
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

    const markerElement = document.createElement("button");
    markerElement.type = "button";
    markerElement.className = "osm-map-marker";
    markerElement.setAttribute("aria-label", initial.label);
    markerElement.title = initial.label;
    markerElementInstance.current = markerElement;
    markerInstance.current = new Marker({ element: markerElement, anchor: "bottom" })
      .setLngLat([initial.longitude, initial.latitude])
      .addTo(map);

    return () => {
      const marker = markerInstance.current;
      if (marker && typeof marker.remove === "function") marker.remove();
      else markerElementInstance.current?.remove();
      markerInstance.current = null;
      markerElementInstance.current = null;
      if (mapInstance.current === map) map.remove();
      mapInstance.current = null;
    };
  }, [routeMode, retryKey]);

  useEffect(() => {
    const marker = markerInstance.current;
    const element = markerElementInstance.current;
    const map = mapInstance.current;
    if (!marker || !element || !map) return;
    marker.setLngLat([longitude, latitude]);
    element.setAttribute("aria-label", label);
    element.title = label;
    if (typeof map.jumpTo === "function") map.jumpTo({ center: [longitude, latitude] });
  }, [latitude, longitude, label, routeMode]);

  useEffect(() => {
    if (!routeGeometry) return;
    const currentMap = mapInstance.current;
    if (!currentMap) return;
    const activeMap = currentMap;
    let active = true;

    function updateRoute() {
      if (!active || mapInstance.current !== activeMap || !activeMap.isStyleLoaded()) return;
      const hasSource = activeMap.getSource("hooma-driving-route");
      const hasLayer = activeMap.getLayer("hooma-driving-route");
      if (!routeGeometry) {
        if (hasLayer) activeMap.removeLayer("hooma-driving-route");
        if (hasSource) activeMap.removeSource("hooma-driving-route");
        return;
      }

      const feature = routeFeature(routeGeometry);
      if (hasSource) {
        (hasSource as GeoJSONSource).setData(feature);
      } else {
        activeMap.addSource("hooma-driving-route", { type: "geojson", data: feature });
      }
      if (!hasLayer) {
        const lineColor = getComputedStyle(activeMap.getContainer())
          .getPropertyValue("--hooma-palette-info")
          .trim();
        activeMap.addLayer({
          id: "hooma-driving-route",
          type: "line",
          source: "hooma-driving-route",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": lineColor || "#afcfe6", "line-width": 5 },
        });
      }

      const lower: [number, number] = [longitude, latitude];
      const upper: [number, number] = [longitude, latitude];
      for (const [lng, lat] of routeGeometry.coordinates) {
        lower[0] = Math.min(lower[0], lng);
        lower[1] = Math.min(lower[1], lat);
        upper[0] = Math.max(upper[0], lng);
        upper[1] = Math.max(upper[1], lat);
      }
      activeMap.fitBounds([lower, upper], { padding: 35, maxZoom: 15, duration: 0 });
    }

    if (activeMap.isStyleLoaded()) updateRoute();
    else activeMap.once("load", updateRoute);
    return () => {
      active = false;
      activeMap.off("load", updateRoute);
    };
  }, [routeGeometry, routeMode, latitude, longitude]);

  if (mapError) {
    return (
      <div className="osm-map-recovery">
        {props.failureFallback ?? (
          <p className="osm-map-message">
            Interactive map unavailable. Use View on map for directions.
          </p>
        )}
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          onClick={() => {
            setMapError(false);
            setRetryKey((key) => key + 1);
          }}
        >
          Retry map
        </button>
      </div>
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
