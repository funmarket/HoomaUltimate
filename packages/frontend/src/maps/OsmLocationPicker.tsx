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
  prefillSearch = false,
  preserveLabelOnMove = false,
  labelMaxLength = 240,
  searchLocations,
  searchErrorMessage,
  onConfirm,
  onCancel,
}: {
  readonly initial: MapPoint | null;
  readonly initialLabel?: string | null;
  readonly prefillSearch?: boolean;
  readonly preserveLabelOnMove?: boolean;
  readonly labelMaxLength?: number;
  readonly searchLocations: (query: string) => Promise<readonly LocationSearchResult[]>;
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
  const labelEditedSinceSelection = useRef(false);
  const [point, setPoint] = useState<MapPoint | null>(
    initial && validPoint(initial) ? initial : null,
  );
  const [label, setLabel] = useState(initialLabel ?? "");
  const [search, setSearch] = useState(prefillSearch ? (initialLabel ?? "") : "");
  const [pending, setPending] = useState<"search" | "gps" | null>(null);
  const [results, setResults] = useState<readonly LocationSearchResult[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [error, setError] = useState("");
  const labelTooLong = label.trim().length > labelMaxLength;
  const canConfirm = point !== null && label.trim().length > 0 && !labelTooLong && !pending;

  // Selecting coordinates never calls a geocoder. Map presentation is optional.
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
    selectionVersion.current++;
    setPending(null);
    setPoint(normalized);
    setResults([]);
    setError("");
    const moved =
      point && (point.latitude !== normalized.latitude || point.longitude !== longitude);
    const preserveEditedLabel = labelEditedSinceSelection.current;
    if (candidateLabel !== undefined) {
      setLabel(candidateLabel.trim());
    } else if (!preserveLabelOnMove && moved && !preserveEditedLabel) {
      // A description of a saved/search-selected private point cannot silently
      // become the description of a different point unless the user entered a
      // new description while an asynchronous selection was pending.
      setLabel("");
    }
    labelEditedSinceSelection.current = false;
    const map = mapRef.current;
    if (!map) return;
    if (!markerRef.current) {
      markerRef.current = new Marker({ draggable: true })
        .setLngLat([longitude, next.latitude])
        .addTo(map);
      markerRef.current.on("dragend", () => {
        const position = markerRef.current?.getLngLat();
        if (position) selectRef.current?.({ longitude: position.lng, latitude: position.lat });
      });
    } else markerRef.current.setLngLat([longitude, next.latitude]);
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
      map = null;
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
    const query = search.trim();
    if (!activeRef.current || !query || pending === "search") return;
    setError("");
    setResults([]);
    setPending("search");
    const version = ++selectionVersion.current;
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
      if (activeRef.current && version === selectionVersion.current) setPending(null);
    }
  }

  function useCurrentLocation() {
    if (!activeRef.current) return;
    setError("");
    const requestedVersion = ++selectionVersion.current;
    setResults([]);
    setPending(null);
    labelEditedSinceSelection.current = false;
    if (!navigator.geolocation) {
      setError("Current location is not available on this device.");
      return;
    }
    setPending("gps");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!activeRef.current || requestedVersion !== selectionVersion.current) return;
        const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        if (!validPoint(next) || Math.abs(next.longitude) > 180) {
          setPending(null);
          setError("Current location returned invalid coordinates. Choose a map point instead.");
          return;
        }
        mapRef.current?.flyTo({ center: [next.longitude, next.latitude], zoom: 16 });
        selectRef.current?.(next);
      },
      () => {
        if (!activeRef.current || requestedVersion !== selectionVersion.current) return;
        setPending(null);
        setError(
          "Unable to read your current location. Choose a point on the map or search for an address.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div className="osm-location-picker">
      <p>
        Choose a map point, use GPS, or search for an address. Then confirm the location and
        description.
      </p>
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
              setPending(null);
              setError("");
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
          disabled={!search.trim() || pending === "search"}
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
                className="hooma-outline-control hooma-action"
                onClick={() => {
                  selectRef.current?.(result, result.label);
                  mapRef.current?.flyTo({ center: [result.longitude, result.latitude], zoom: 15 });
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
      {pending ? (
        <p role="status">
          {pending === "search" ? "Searching for places…" : "Getting your location…"}
        </p>
      ) : null}
      <label className="osm-location-picker__field">
        <span>Location description</span>
        <input
          value={label}
          maxLength={labelMaxLength}
          onChange={(event) => {
            confirmedVersion.current = null;
            labelEditedSinceSelection.current = true;
            setLabel(event.target.value);
          }}
        />
      </label>
      <p>
        Describe the selected point in your own words. This description is not a verified address.
      </p>
      {labelTooLong ? (
        <p role="alert">Use a description of {labelMaxLength} characters or fewer.</p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="osm-location-picker__actions">
        <button
          type="button"
          className="osm-location-picker__button"
          disabled={pending === "gps"}
          onClick={useCurrentLocation}
        >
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
