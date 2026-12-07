import type { GeocodedLocation } from "@hooma/contracts/geolocation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  isGeographicCoordinates,
  toGeoJsonPosition,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { createBrowserDeviceLocation } from "./device/browser-device-location";
import {
  createDeviceLocationSession,
  type DeviceLocationSession,
} from "./device/device-location-session";
import { osmRasterStyle } from "./osm-raster-style";

setWorkerUrl(workerUrl);

export type MapPoint = GeographicCoordinates;
export type LocationSearchResult = GeocodedLocation & {
  readonly canonicalPlace?: { readonly id: string; readonly name: string };
};

export function OsmLocationPicker({
  initial,
  initialLabel,
  prefillSearch = false,
  preserveLabelOnMove = false,
  labelMaxLength = 240,
  searchLocations,
  searchErrorMessage,
  lookupAddress,
  onConfirm,
  onCancel,
}: {
  readonly initial: MapPoint | null;
  readonly initialLabel?: string | null;
  readonly prefillSearch?: boolean;
  readonly preserveLabelOnMove?: boolean;
  readonly labelMaxLength?: number;
  readonly searchLocations: (query: string) => Promise<readonly LocationSearchResult[]>;
  readonly lookupAddress?: (
    point: MapPoint,
    signal: AbortSignal,
  ) => Promise<LocationSearchResult | null>;
  readonly searchErrorMessage?: (reason: unknown) => string;
  readonly onConfirm: (point: MapPoint, label: string) => void;
  readonly onCancel: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const selectRef = useRef<((point: MapPoint, candidateLabel?: string) => void) | null>(null);
  const deviceLocation = useRef<DeviceLocationSession | null>(null);
  const selectionRequest = useRef<AbortController | null>(null);
  const activeRef = useRef(false);
  const selectionVersion = useRef(0);
  const confirmedVersion = useRef<number | null>(null);
  const labelEditedSinceSelection = useRef(false);
  const [point, setPoint] = useState<MapPoint | null>(
    initial && isGeographicCoordinates(initial) ? initial : null,
  );
  const [label, setLabel] = useState(initialLabel ?? "");
  const [search, setSearch] = useState(prefillSearch ? (initialLabel ?? "") : "");
  const [pending, setPending] = useState<"search" | "gps" | "address" | null>(null);
  const [results, setResults] = useState<readonly LocationSearchResult[]>([]);
  const [automaticAddress, setAutomaticAddress] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [error, setError] = useState("");
  const labelTooLong = label.trim().length > labelMaxLength;
  const canConfirm = point !== null && label.trim().length > 0 && !labelTooLong && !pending;

  function invalidateSelection() {
    selectionRequest.current?.abort();
    selectionRequest.current = null;
    return ++selectionVersion.current;
  }

  // Private callers do not supply address lookup. Public Place editors can opt in per session.
  function selectPoint(next: MapPoint, candidateLabel?: string) {
    if (!activeRef.current) return;
    const longitude =
      next.longitude < -180 || next.longitude > 180
        ? ((((next.longitude + 180) % 360) + 360) % 360) - 180
        : next.longitude;
    const normalized = { latitude: next.latitude, longitude };
    if (!isGeographicCoordinates(normalized)) {
      setError("Choose valid coordinates within the map's latitude range.");
      return;
    }
    invalidateSelection();
    setPending(null);
    setPoint(normalized);
    setResults([]);
    setError("");
    const moved = !point || point.latitude !== normalized.latitude || point.longitude !== longitude;
    const preserveEditedLabel = labelEditedSinceSelection.current && (!point || pending === "gps");
    if (candidateLabel !== undefined) {
      setLabel(candidateLabel.trim());
    } else if (
      moved &&
      !preserveEditedLabel &&
      (automaticAddress || (point && !preserveLabelOnMove))
    ) {
      // A description of a saved/search-selected private point cannot silently
      // become the description of a different point unless the user entered a
      // new description while an asynchronous selection was pending.
      setLabel("");
    }
    labelEditedSinceSelection.current = false;
    if (candidateLabel === undefined && automaticAddress && moved && !preserveEditedLabel) {
      void findAddress(normalized);
    }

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
    const session = createDeviceLocationSession(createBrowserDeviceLocation());
    deviceLocation.current = session;
    let map: MapLibreMap | null = null;
    try {
      if (container.current) {
        map = new MapLibreMap({
          container: container.current,
          style: osmRasterStyle,
          center:
            initial && isGeographicCoordinates(initial)
              ? [initial.longitude, initial.latitude]
              : [0, 0],
          zoom: initial && isGeographicCoordinates(initial) ? 14 : 1,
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
        if (initial && isGeographicCoordinates(initial)) {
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
      invalidateSelection();
      session.dispose();
      deviceLocation.current = null;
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
    const version = invalidateSelection();
    try {
      const matches = await searchLocations(query);
      if (!activeRef.current || version !== selectionVersion.current) return;
      if (
        !Array.isArray(matches) ||
        matches.some(
          (match) =>
            !match ||
            typeof match.label !== "string" ||
            !match.label.trim() ||
            !isGeographicCoordinates(match),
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

  async function useCurrentLocation() {
    const session = deviceLocation.current;
    if (!activeRef.current || !session) return;
    const version = invalidateSelection();
    const controller = new AbortController();
    selectionRequest.current = controller;
    setError("");
    setResults([]);
    labelEditedSinceSelection.current = false;
    setPending("gps");
    const result = await session.acquire(
      { freshness: "RECENT_ALLOWED", highAccuracy: true, maximumAgeMs: 60_000, timeoutMs: 10_000 },
      controller.signal,
    );
    if (!activeRef.current || version !== selectionVersion.current) return;
    selectionRequest.current = null;
    setPending(null);
    if (!result.ok) {
      if (result.reason === "CANCELLED") return;
      setError(
        result.reason === "UNSUPPORTED"
          ? "Current location is not available on this device."
          : result.reason === "PERMISSION_DENIED"
            ? "Unable to read your location. Allow location access, or search or select a point."
            : "Unable to read your current location. Choose a map point or search for an address.",
      );
      return;
    }
    const next = result.location.coordinates;
    selectRef.current?.(next);
    mapRef.current?.flyTo({ center: toGeoJsonPosition(next), zoom: 16 });
  }

  async function findAddress(next: MapPoint) {
    if (!activeRef.current || !lookupAddress) return;
    const version = invalidateSelection();
    const controller = new AbortController();
    selectionRequest.current = controller;
    setPending("address");
    setError("");
    try {
      const match = await lookupAddress(next, controller.signal);
      if (!activeRef.current || version !== selectionVersion.current) return;
      if (match && typeof match.label === "string" && match.label.trim()) {
        setLabel(match.label.trim().slice(0, labelMaxLength));
        labelEditedSinceSelection.current = false;
      } else setError("No address found for this point. You can enter a description.");
    } catch (reason) {
      if (activeRef.current && version === selectionVersion.current) {
        setError(
          searchErrorMessage?.(reason) ?? "Address lookup is unavailable. Enter a description.",
        );
      }
    } finally {
      if (activeRef.current && version === selectionVersion.current) {
        selectionRequest.current = null;
        setPending(null);
      }
    }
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
              invalidateSelection();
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
                {result.canonicalPlace
                  ? `${result.canonicalPlace.name} · ${result.label}`
                  : result.label}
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
          {pending === "search"
            ? "Searching for places…"
            : pending === "gps"
              ? "Getting your location…"
              : "Looking up an address…"}
        </p>
      ) : null}
      <label className="osm-location-picker__field">
        <span>Location description</span>
        <input
          value={label}
          maxLength={labelMaxLength}
          onChange={(event) => {
            if (pending === "address") {
              invalidateSelection();
              setPending(null);
            }
            confirmedVersion.current = null;
            labelEditedSinceSelection.current = true;
            setLabel(event.target.value);
          }}
        />
      </label>
      {lookupAddress ? (
        <div>
          <button
            type="button"
            className="osm-location-picker__button"
            disabled={!point || !!pending}
            onClick={() => {
              if (point && !pending) void findAddress(point);
            }}
          >
            Look up address for selected point
          </button>
          <p>Address lookup sends the selected point to the OpenStreetMap geocoding provider.</p>
          <label className="osm-location-picker__auto">
            <input
              type="checkbox"
              checked={automaticAddress}
              onChange={(event) => {
                const enabled = event.currentTarget.checked;
                setAutomaticAddress(enabled);
                if (!enabled && pending === "address") {
                  invalidateSelection();
                  setPending(null);
                }
              }}
            />
            Look up addresses automatically as I move the point
          </label>
        </div>
      ) : null}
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
          onClick={() => void useCurrentLocation()}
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
            invalidateSelection();
            onCancel();
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
