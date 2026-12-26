import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./osm-raster-map.css";
import type { OsmRasterMapProps } from "./DeferredOsmRasterMap";
import { observeOsmMapFailure } from "./observe-osm-map-failure";
import { osmMapOptions, osmRasterStyle } from "./osm-raster-style";
import { mapRouteColor } from "./map-route-color";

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

/** Opens the map on everything it shows. */
function fitTo(map: MapLibreMap, points: readonly (readonly [number, number])[]) {
  const longitudes = points.map(([longitude]) => longitude);
  const latitudes = points.map(([, latitude]) => latitude);
  map.fitBounds(
    [
      [Math.min(...longitudes), Math.min(...latitudes)],
      [Math.max(...longitudes), Math.max(...latitudes)],
    ],
    // Room for the pin above its point and for the zoom buttons at the right.
    { padding: { top: 55, right: 75, bottom: 35, left: 35 }, maxZoom: 15, duration: 0 },
  );
}

export function OsmRasterMap(props: OsmRasterMapProps) {
  const { latitude, longitude, label, routeGeometry } = props;
  const routeMode = Boolean(routeGeometry);
  /** A refresh brings the same points in a new list, which must not move the map again. */
  const journeyKey = JSON.stringify(props.journeyPoints ?? []);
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
        ...osmMapOptions,
        style: osmRasterStyle,
        center: [initial.longitude, initial.latitude],
        zoom: 14,
        minZoom: 0,
        maxZoom: 19,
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

    observeOsmMapFailure(map, failMap);

    const markerElement = document.createElement("button");
    markerElement.type = "button";
    markerElement.className = latestProps.current.markerSrc
      ? "osm-map-marker osm-map-marker--pin"
      : "osm-map-marker";
    markerElement.setAttribute("aria-label", initial.label);
    markerElement.title = initial.label;
    if (latestProps.current.markerSrc) {
      const pin = document.createElement("img");
      pin.src = latestProps.current.markerSrc;
      pin.alt = "";
      pin.draggable = false;
      markerElement.append(pin);
    }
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
  }, [routeMode, retryKey, props.markerSrc]);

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
    const map = mapInstance.current;
    const points = latestProps.current.journeyPoints ?? [];
    if (!map || !points.length) return;
    const markers = points.map((point) => {
      const element = document.createElement("span");
      element.className = `osm-track-mark osm-track-mark--${point.stopNumber ? "stop" : "start"}`;
      if (point.stopNumber) element.textContent = String(point.stopNumber);
      element.setAttribute("role", "img");
      element.setAttribute("aria-label", point.label);
      element.title = point.label;
      return new Marker({ element }).setLngLat([point.longitude, point.latitude]).addTo(map);
    });
    if (!routeMode)
      fitTo(map, [
        [longitude, latitude],
        ...points.map((point) => [point.longitude, point.latitude] as const),
      ]);
    return () => markers.forEach((marker) => marker.remove());
  }, [journeyKey, latitude, longitude, routeMode, retryKey, props.markerSrc]);

  useEffect(() => {
    const geometry = routeGeometry;
    if (!geometry) return;
    const currentMap = mapInstance.current;
    if (!currentMap) return;
    const activeMap = currentMap;
    let active = true;

    const updateRoute = () => {
      if (!active || mapInstance.current !== activeMap || !activeMap.isStyleLoaded()) return;
      const hasSource = activeMap.getSource("hooma-driving-route");
      const hasLayer = activeMap.getLayer("hooma-driving-route");
      const feature = routeFeature(geometry);
      if (hasSource) {
        (hasSource as GeoJSONSource).setData(feature);
      } else {
        activeMap.addSource("hooma-driving-route", { type: "geojson", data: feature });
      }
      if (!hasLayer) {
        activeMap.addLayer({
          id: "hooma-driving-route",
          type: "line",
          source: "hooma-driving-route",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": mapRouteColor, "line-width": 5 },
        });
      }

      fitTo(activeMap, [[longitude, latitude], ...geometry.coordinates]);
    };

    if (activeMap.isStyleLoaded()) updateRoute();
    else activeMap.once("load", updateRoute);
    return () => {
      active = false;
      activeMap.off("load", updateRoute);
    };
  }, [routeGeometry, routeMode, latitude, longitude, retryKey]);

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
