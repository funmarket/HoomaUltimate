import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export type MapPoint = { readonly latitude: number; readonly longitude: number };
export type LocationSearchResult = MapPoint & { readonly label: string };

export function OsmLocationPicker({
  initial,
  initialLabel,
  searchLocations,
  reverseLocation,
  onConfirm,
  onCancel,
}: {
  readonly initial: MapPoint | null;
  readonly initialLabel?: string | null;
  readonly searchLocations: (query: string) => Promise<readonly LocationSearchResult[]>;
  readonly reverseLocation: (
    latitude: number,
    longitude: number,
  ) => Promise<LocationSearchResult | null>;
  readonly onConfirm: (point: MapPoint, label: string) => void;
  readonly onCancel: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const selectRef = useRef<((longitude: number, latitude: number, label?: string) => void) | null>(
    null,
  );
  const activeRef = useRef(false);
  const selectionVersion = useRef(0);
  const [point, setPoint] = useState<MapPoint | null>(initial);
  const [label, setLabel] = useState(initialLabel ?? "");
  const [search, setSearch] = useState(initialLabel ?? "");
  const [results, setResults] = useState<readonly LocationSearchResult[]>([]);
  const [resolving, setResolving] = useState(false);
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
    const select = (longitude: number, latitude: number, candidateLabel?: string) => {
      const version = ++selectionVersion.current;
      setError("");
      longitude = ((((longitude + 180) % 360) + 360) % 360) - 180;
      const next = { latitude, longitude };
      setPoint(next);
      setLabel(candidateLabel ?? "");
      if (candidateLabel) setSearch(candidateLabel);
      else {
        setResolving(true);
        void reverseLocation(latitude, longitude)
          .then((result) => {
            if (!activeRef.current || version !== selectionVersion.current) return;
            if (result) {
              setLabel(result.label);
              setSearch(result.label);
            } else
              setError(
                "Could not resolve this point to an address. Choose a search result or try again.",
              );
          })
          .catch(() => {
            if (activeRef.current && version === selectionVersion.current)
              setError("Address lookup is unavailable. Keep the last confirmed location or retry.");
          })
          .finally(() => {
            if (activeRef.current && version === selectionVersion.current) setResolving(false);
          });
      }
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
    if (initial) select(initial.longitude, initial.latitude, initialLabel ?? undefined);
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

  async function findLocations() {
    setError("");
    setResults([]);
    const version = ++selectionVersion.current;
    setResolving(false);
    try {
      const matches = await searchLocations(search.trim());
      if (!activeRef.current || version !== selectionVersion.current) return;
      setResults(matches);
      if (!matches.length) setError("No locations found. Try a more specific address.");
    } catch {
      if (activeRef.current && version === selectionVersion.current)
        setError("Address search is unavailable. You can still choose a map point.");
    }
  }

  function useCurrentLocation() {
    if (!mapRef.current) {
      setError("Map unavailable. Cancel and try again.");
      return;
    }
    setError("");
    const requestedVersion = ++selectionVersion.current;
    setResolving(false);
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
      <p>Search an address or tap the map, then confirm the location.</p>
      <div className="osm-location-picker__search">
        <label className="osm-location-picker__field">
          <span>Address or place</span>
          <input
            value={search}
            onChange={(event) => {
              selectionVersion.current++;
              setSearch(event.target.value);
              setResults([]);
              setResolving(false);
            }}
            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void findLocations();
              }
            }}
          />
        </label>
        <button type="button" disabled={!search.trim()} onClick={() => void findLocations()}>
          Search
        </button>
      </div>
      {results.length ? (
        <ul className="osm-location-picker__results">
          {results.map((result, index) => (
            <li key={`${result.latitude}:${result.longitude}:${index}`}>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setResults([]);
                  setResolving(false);
                  mapRef.current?.flyTo({ center: [result.longitude, result.latitude], zoom: 15 });
                  selectRef.current?.(result.longitude, result.latitude, result.label);
                }}
              >
                {result.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
          disabled={!point || !label.trim() || resolving}
          onClick={() => {
            if (point && label.trim()) onConfirm(point, label.trim());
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
