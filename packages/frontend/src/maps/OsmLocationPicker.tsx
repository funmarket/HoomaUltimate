import { useEffect, useRef, useState } from "react";
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export type MapPoint = { readonly latitude: number; readonly longitude: number };

export function OsmLocationPicker({
  initial,
  onConfirm,
  onCancel,
}: {
  readonly initial: MapPoint | null;
  readonly onConfirm: (point: MapPoint) => void;
  readonly onCancel: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const selectRef = useRef<((longitude: number, latitude: number) => void) | null>(null);
  const activeRef = useRef(false);
  const selectionVersion = useRef(0);
  const [point, setPoint] = useState<MapPoint | null>(initial);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!container.current) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        style: osmRasterStyle,
        center: initial ? [initial.longitude, initial.latitude] : [0, 0],
        zoom: initial ? 14 : 1,
        attributionControl: { compact: false },
        cooperativeGestures: true,
      });
    } catch {
      setError("Map unavailable. Cancel and try again.");
      return;
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.on("error", () => setError("The map could not load completely. Cancel and try again."));
    activeRef.current = true;
    const select = (longitude: number, latitude: number) => {
      selectionVersion.current++;
      longitude = ((((longitude + 180) % 360) + 360) % 360) - 180;
      setPoint({ latitude, longitude });
      if (!markerRef.current) {
        markerRef.current = new Marker({ draggable: true })
          .setLngLat([longitude, latitude])
          .addTo(map);
        markerRef.current.on("dragend", () => {
          const position = markerRef.current?.getLngLat();
          if (position) select(position.lng, position.lat);
        });
      } else markerRef.current.setLngLat([longitude, latitude]);
    };
    selectRef.current = select;
    if (initial) select(initial.longitude, initial.latitude);
    map.on("click", (event) => select(event.lngLat.lng, event.lngLat.lat));
    return () => {
      selectionVersion.current++;
      activeRef.current = false;
      selectRef.current = null;
      markerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  function useCurrentLocation() {
    if (!mapRef.current) {
      setError("Map unavailable. Cancel and try again.");
      return;
    }
    setError("");
    const requestedVersion = ++selectionVersion.current;
    if (!navigator.geolocation) {
      setError("Current location is not available on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!activeRef.current || requestedVersion !== selectionVersion.current) return;
        const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        const map = mapRef.current;
        if (!map) return;
        map.flyTo({ center: [next.longitude, next.latitude], zoom: 16 });
        selectRef.current?.(next.longitude, next.latitude);
      },
      () => {
        if (activeRef.current && requestedVersion === selectionVersion.current)
          setError("Unable to read your current location. Choose a point on the map.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div className="osm-location-picker">
      <p>Tap the map or move the pin, then confirm the location.</p>
      <div
        className="osm-map-canvas"
        ref={container}
        role="region"
        aria-label="Choose location on map"
      />
      {error ? <p role="alert">{error}</p> : null}
      <div className="osm-location-picker__actions">
        <button type="button" className="osm-location-picker__button" onClick={useCurrentLocation}>
          Use current location
        </button>
        <button
          type="button"
          className="osm-location-picker__button"
          onClick={() => {
            const p = mapRef.current?.getCenter();
            if (p) selectRef.current?.(p.lng, p.lat);
          }}
        >
          Select map center
        </button>
        <button
          type="button"
          className="osm-location-picker__button osm-location-picker__button--primary"
          disabled={!point}
          onClick={() => {
            if (point) onConfirm(point);
          }}
        >
          Confirm location
        </button>
        <button type="button" className="osm-location-picker__button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
