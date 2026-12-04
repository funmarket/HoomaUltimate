import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export type MapPoint = { readonly latitude: number; readonly longitude: number };
export type LocationSearchResult = MapPoint & { readonly label: string };

function validPoint(point: MapPoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Math.abs(point.latitude) <= 90 &&
    Number.isFinite(point.longitude)
  );
}

export function OsmLocationPicker({
  initial,
  initialLabel,
  searchLocations,
  reverseLocation,
  searchErrorMessage,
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
  readonly searchErrorMessage?: (reason: unknown) => string;
  readonly onConfirm: (point: MapPoint, label: string) => void;
  readonly onCancel: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const selectRef = useRef<((point: MapPoint, candidateLabel?: string) => void) | null>(null);
  const activeRef = useRef(false);
  const selectionVersion = useRef(0);
  const confirmedVersion = useRef<number | null>(null);
  const [point, setPoint] = useState<MapPoint | null>(
    initial && validPoint(initial) ? initial : null,
  );
  const [label, setLabel] = useState(initialLabel ?? "");
  const [search, setSearch] = useState(initialLabel ?? "");
  const [results, setResults] = useState<readonly LocationSearchResult[]>([]);
  const [resolving, setResolving] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [error, setError] = useState("");
  const canConfirm = point !== null && label.trim().length > 0 && !resolving;

  function selectPoint(next: MapPoint, candidateLabel?: string) {
    if (!activeRef.current) return;
    if (!validPoint(next)) {
      setError("Choose valid coordinates within the map's latitude range.");
      return;
    }
    const longitude =
      next.longitude >= -180 && next.longitude <= 180
        ? next.longitude
        : ((((next.longitude + 180) % 360) + 360) % 360) - 180;
    const normalized = { latitude: next.latitude, longitude };
    const version = ++selectionVersion.current;
    setPoint(normalized);
    setResults([]);
    setError("");

    if (candidateLabel !== undefined) {
      setLabel(candidateLabel.trim());
      setSearch(candidateLabel.trim());
      setResolving(false);
    } else {
      setLabel("");
      setSearch("");
      setResolving(true);
      void reverseLocation(normalized.latitude, normalized.longitude)
        .then((result) => {
          if (!activeRef.current || version !== selectionVersion.current) return;
          if (result && typeof result.label === "string" && result.label.trim()) {
            const resolvedLabel = result.label.trim();
            setLabel(resolvedLabel);
            setSearch(resolvedLabel);
          } else {
            setError(
              "Could not resolve this point to an address. Search for a place or try again.",
            );
          }
        })
        .catch((reason) => {
          if (activeRef.current && version === selectionVersion.current)
            setError(
              searchErrorMessage?.(reason) ??
                "Address lookup is unavailable. Search for a place or try again.",
            );
        })
        .finally(() => {
          if (activeRef.current && version === selectionVersion.current) setResolving(false);
        });
    }

    const map = mapRef.current;
    if (!map) return;
    if (!markerRef.current) {
      markerRef.current = new Marker({ draggable: true })
        .setLngLat([longitude, normalized.latitude])
        .addTo(map);
      markerRef.current.on("dragend", () => {
        const position = markerRef.current?.getLngLat();
        if (position) selectRef.current?.({ longitude: position.lng, latitude: position.lat });
      });
    } else markerRef.current.setLngLat([longitude, normalized.latitude]);
  }

  useEffect(() => {
    selectRef.current = selectPoint;
  });

  useEffect(() => {
    activeRef.current = true;
    let map: MapLibreMap | null = null;
    try {
      if (container.current) {
        map = new MapLibreMap({
          container: container.current,
          style: osmRasterStyle,
          center: initial && validPoint(initial) ? [initial.longitude, initial.latitude] : [0, 0],
          zoom: initial && validPoint(initial) ? 14 : 1,
          attributionControl: { compact: false },
          cooperativeGestures: true,
        });
        mapRef.current = map;
        map.addControl(new NavigationControl({ showCompass: false }), "top-right");
        map.on("error", () => {
          if (activeRef.current)
            setMapError("The map could not load completely. Address search is still available.");
        });
        map.on("click", (event) =>
          selectRef.current?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng }),
        );
        if (initial && validPoint(initial)) {
          markerRef.current = new Marker({ draggable: true })
            .setLngLat([initial.longitude, initial.latitude])
            .addTo(map);
          markerRef.current.on("dragend", () => {
            const position = markerRef.current?.getLngLat();
            if (position) selectRef.current?.({ longitude: position.lng, latitude: position.lat });
          });
        }
        setMapReady(true);
      }
    } catch {
      map?.remove();
      mapRef.current = null;
      setMapReady(false);
      setMapError("Map unavailable. You can still search for an address or use GPS.");
    }
    return () => {
      selectionVersion.current++;
      activeRef.current = false;
      selectRef.current = null;
      markerRef.current = null;
      mapRef.current = null;
      map?.remove();
    };
  }, []);

  async function findLocations() {
    if (!activeRef.current) return;
    const query = search.trim();
    setError("");
    setResults([]);
    setPoint(null);
    setLabel("");
    markerRef.current?.remove();
    markerRef.current = null;
    const version = ++selectionVersion.current;
    setResolving(Boolean(query));
    if (!query) {
      setResolving(false);
      setError("Enter an address or place to search.");
      return;
    }
    try {
      const matches = await searchLocations(query);
      if (!activeRef.current || version !== selectionVersion.current) return;
      if (
        !Array.isArray(matches) ||
        matches.some(
          (match) =>
            !match ||
            !validPoint(match) ||
            Math.abs(match.longitude) > 180 ||
            typeof match.label !== "string" ||
            !match.label.trim(),
        )
      ) {
        setError("Address search returned invalid locations. Try again.");
        return;
      }
      setResults(matches);
      if (!matches.length) setError("No locations found. Try a more specific address.");
    } catch (reason) {
      if (activeRef.current && version === selectionVersion.current)
        setError(
          searchErrorMessage?.(reason) ??
            "Address search is unavailable. You can still choose a map point or use GPS.",
        );
    } finally {
      if (activeRef.current && version === selectionVersion.current) setResolving(false);
    }
  }

  function useCurrentLocation() {
    if (!activeRef.current) return;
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
        if (!validPoint(next)) {
          setError("Current location returned invalid coordinates. Choose a map point instead.");
          return;
        }
        mapRef.current?.flyTo({ center: [next.longitude, next.latitude], zoom: 16 });
        selectRef.current?.(next);
      },
      () => {
        if (activeRef.current && requestedVersion === selectionVersion.current)
          setError(
            "Unable to read your current location. Choose a point on the map or search for an address.",
          );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div className="osm-location-picker">
      <p>Search an address or place, tap the map, or use GPS. Then confirm the location.</p>
      <div className="osm-location-picker__search">
        <label className="osm-location-picker__field">
          <span>Address or place</span>
          <input
            value={search}
            maxLength={200}
            onChange={(event) => {
              selectionVersion.current++;
              setSearch(event.target.value);
              setResults([]);
              setPoint(null);
              setLabel("");
              setResolving(false);
              setError("");
              markerRef.current?.remove();
              markerRef.current = null;
            }}
            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void findLocations();
              }
            }}
          />
        </label>
        <button
          type="button"
          disabled={!search.trim() || resolving}
          onClick={() => void findLocations()}
        >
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
                  mapRef.current?.flyTo({ center: [result.longitude, result.latitude], zoom: 15 });
                  selectRef.current?.(result, result.label);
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
      {mapError ? <p role="alert">{mapError}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="osm-location-picker__actions">
        <button type="button" className="osm-location-picker__button" onClick={useCurrentLocation}>
          Use current location
        </button>
        <button
          type="button"
          className="osm-location-picker__button"
          disabled={!mapReady}
          onClick={() => {
            const center = mapRef.current?.getCenter();
            if (center) selectRef.current?.({ latitude: center.lat, longitude: center.lng });
          }}
        >
          Select map center
        </button>
        <button
          type="button"
          className="osm-location-picker__button osm-location-picker__button--primary"
          disabled={!canConfirm}
          onClick={() => {
            if (
              !activeRef.current ||
              !canConfirm ||
              !point ||
              confirmedVersion.current === selectionVersion.current
            )
              return;
            selectionVersion.current++;
            confirmedVersion.current = selectionVersion.current;
            onConfirm(point, label.trim());
          }}
        >
          Confirm location
        </button>
        <button
          type="button"
          className="osm-location-picker__button"
          onClick={() => {
            if (!activeRef.current) return;
            activeRef.current = false;
            selectionVersion.current++;
            onCancel();
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
