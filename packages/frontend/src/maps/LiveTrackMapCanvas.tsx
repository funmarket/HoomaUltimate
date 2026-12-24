import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./osm-raster-map.css";
import type { LiveTrackMapProps } from "./LiveTrackMap";
import { observeOsmMapFailure } from "./observe-osm-map-failure";
import { osmMapOptions, osmRasterStyle } from "./osm-raster-style";
import { headingDegrees, kilometrePoints, trackEnds } from "./track-geometry";

const TRACK = "hooma-live-track";
const ACCURACY = "hooma-live-accuracy";

function trackFeature(segments: LiveTrackMapProps["segments"]) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "MultiLineString" as const,
      coordinates: segments
        .filter((part) => part.length > 1)
        .map((part) => part.map((point): [number, number] => [point.longitude, point.latitude])),
    },
  };
}

/** The circle inside which the device is, drawn as a polygon so that it scales with the map. */
function accuracyFeature(current: LiveTrackMapProps["current"]) {
  const ring: [number, number][] = [];
  if (current) {
    const { latitude, longitude } = current.coordinates;
    const north = current.accuracyMeters / 111_320;
    const east = north / Math.max(Math.cos((latitude * Math.PI) / 180), 0.01);
    for (let step = 0; step <= 32; step++) {
      const angle = (step / 32) * 2 * Math.PI;
      ring.push([longitude + east * Math.cos(angle), latitude + north * Math.sin(angle)]);
    }
  }
  return {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "Polygon" as const, coordinates: ring.length ? [ring] : [] },
  };
}

function mark(map: MapLibreMap, kind: string, point: [number, number]) {
  const element = document.createElement("span");
  element.className = `osm-track-mark osm-track-mark--${kind}`;
  return new Marker({ element }).setLngLat(point).addTo(map);
}

export function LiveTrackMapCanvas(props: LiveTrackMapProps) {
  const latest = useRef(props);
  latest.current = props;
  const container = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<MapLibreMap | null>(null);
  const marks = useRef(new globalThis.Map<string, Marker>());
  const fitted = useRef(false);
  const loaded = useRef(false);
  const [mapError, setMapError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  function draw() {
    const map = mapInstance.current;
    if (!map || !loaded.current) return;
    const { segments, current, follow, finished } = latest.current;
    const { points, start, finish } = trackEnds(segments);
    const color = () =>
      getComputedStyle(map.getContainer()).getPropertyValue("--hooma-palette-info").trim() ||
      "#afcfe6";

    for (const [id, data] of [
      [ACCURACY, accuracyFeature(current)],
      [TRACK, trackFeature(segments)],
    ] as const) {
      const source = map.getSource(id);
      if (source) (source as GeoJSONSource).setData(data);
      else map.addSource(id, { type: "geojson", data });
    }
    if (!map.getLayer(ACCURACY))
      map.addLayer({
        id: ACCURACY,
        type: "fill",
        source: ACCURACY,
        paint: { "fill-color": color(), "fill-opacity": 0.25 },
      });
    // A light edge under the line keeps the route readable over streets of any colour.
    if (!map.getLayer(`${TRACK}-casing`))
      map.addLayer({
        id: `${TRACK}-casing`,
        type: "line",
        source: TRACK,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#fff", "line-width": 9 },
      });
    if (!map.getLayer(TRACK))
      map.addLayer({
        id: TRACK,
        type: "line",
        source: TRACK,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": color(), "line-width": 5 },
      });

    const wanted = {
      start,
      finish: finished ? finish : undefined,
      here: finished ? undefined : current?.coordinates,
    };
    for (const [kind, point] of Object.entries(wanted)) {
      const marker = marks.current.get(kind);
      if (!point) {
        marker?.remove();
        marks.current.delete(kind);
      } else if (marker) marker.setLngLat([point.longitude, point.latitude]);
      else marks.current.set(kind, mark(map, kind, [point.longitude, point.latitude]));
    }

    // Kilometres only ever get added while running, so existing marks stay where they are.
    const reached = kilometrePoints(segments);
    reached.forEach((point, index) => {
      const id = `km${index + 1}`;
      if (marks.current.has(id)) return;
      const marker = mark(map, "km", [point.longitude, point.latitude]);
      marker.getElement().textContent = String(index + 1);
      marks.current.set(id, marker);
    });
    for (const [id, marker] of marks.current)
      if (id.startsWith("km") && Number(id.slice(2)) > reached.length) {
        marker.remove();
        marks.current.delete(id);
      }

    const here = marks.current.get("here")?.getElement();
    const heading = headingDegrees(segments);
    if (here && heading !== undefined) {
      here.dataset.heading = String(heading);
      here.style.setProperty("--heading", `${heading}deg`);
    }

    if (follow && current) {
      map.jumpTo({ center: [current.coordinates.longitude, current.coordinates.latitude] });
    } else if (!follow && !fitted.current && points.length > 1) {
      // A summary is fitted once; a runner who pans away mid-run is left where they are.
      const longitudes = points.map((point) => point.longitude);
      const latitudes = points.map((point) => point.latitude);
      map.fitBounds(
        [
          [Math.min(...longitudes), Math.min(...latitudes)],
          [Math.max(...longitudes), Math.max(...latitudes)],
        ],
        { padding: 48, maxZoom: 17, duration: 0 },
      );
    }
    if (points.length > 1) fitted.current = true;
  }

  useEffect(() => {
    if (!container.current) return;
    const initial = latest.current;
    const center = initial.current?.coordinates ?? trackEnds(initial.segments).start;
    if (!center) return;
    setMapError(false);
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        ...osmMapOptions,
        // One finger pans a map being run with; a finished one sits in a page that must scroll.
        cooperativeGestures: Boolean(initial.finished),
        style: osmRasterStyle,
        center: [center.longitude, center.latitude],
        zoom: 16,
        maxZoom: 19,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      setMapError(true);
      return;
    }
    mapInstance.current = map;
    fitted.current = false;
    loaded.current = false;
    map.keyboard.disableRotation();
    map.touchZoomRotate.disableRotation();
    observeOsmMapFailure(map, () => {
      if (mapInstance.current !== map) return;
      mapInstance.current = null;
      marks.current.clear();
      map.remove();
      setMapError(true);
    });
    map.on("dragstart", () => latest.current.onFollowChange?.(false));
    // Not isStyleLoaded(): that is false again while tiles load, and updates would be lost.
    map.on("load", () => {
      loaded.current = true;
      draw();
    });
    return () => {
      marks.current.clear();
      if (mapInstance.current === map) {
        mapInstance.current = null;
        map.remove();
      }
    };
  }, [retryKey, props.finished]);

  useEffect(() => {
    if (!mapError) return;
    const retry = () => {
      setMapError(false);
      setRetryKey((key) => key + 1);
    };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [mapError]);

  useEffect(draw, [props.segments, props.current, props.follow, props.finished]);

  if (mapError) {
    return (
      <div className="osm-map-recovery">
        {props.failureFallback ?? <p className="osm-map-message">Interactive map unavailable.</p>}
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
      <div className="osm-map-canvas" ref={container} role="region" aria-label={props.label} />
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
