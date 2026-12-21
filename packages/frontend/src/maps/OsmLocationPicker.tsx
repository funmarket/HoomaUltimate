import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  isGeographicCoordinates,
  toGeoJsonPosition,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import { createDeviceLocation } from "./device/create-device-location";
import {
  createDeviceLocationSession,
  type DeviceLocationSession,
} from "./device/device-location-session";
import { observeOsmMapFailure } from "./observe-osm-map-failure";
import { osmMapOptions, osmRasterStyle, tileFreeRouteStyle } from "./osm-raster-style";

export type MapPoint = GeographicCoordinates;
export type LocationSearchResult = GeographicLocationCandidate;

export function OsmLocationPicker({
  initial,
  initialLabel,
  prefillSearch = false,
  preserveLabelOnMove = false,
  labelMaxLength = 240,
  presentation = "full",
  localOnly = false,
  searchLocations,
  searchErrorMessage,
  lookupAddress,
  automaticAddressByDefault = false,
  onConfirm,
  onCancel,
}: {
  readonly initial: MapPoint | null;
  readonly initialLabel?: string | null;
  readonly prefillSearch?: boolean;
  readonly preserveLabelOnMove?: boolean;
  readonly labelMaxLength?: number;
  readonly presentation?: "full" | "lite" | "gps-first";
  /** Keep the picker interactive without requesting external tiles or geocoding. */
  readonly localOnly?: boolean;
  readonly searchLocations?: (
    query: string,
    signal: AbortSignal,
  ) => Promise<readonly LocationSearchResult[]>;
  readonly lookupAddress?: (
    point: MapPoint,
    signal: AbortSignal,
  ) => Promise<LocationSearchResult | null>;
  /** Only meaningful with `lookupAddress`: describe every selected point automatically until the user turns it off. */
  readonly automaticAddressByDefault?: boolean;
  readonly searchErrorMessage?: (reason: unknown) => string;
  readonly onConfirm: (point: MapPoint, label: string) => void;
  readonly onCancel: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const selectRef = useRef<
    ((point: MapPoint, candidateLabel?: string, deviceFix?: boolean) => void) | null
  >(null);
  const deviceLocation = useRef<DeviceLocationSession | null>(null);
  const selectionRequest = useRef<AbortController | null>(null);
  const activeRef = useRef(false);
  const selectionVersion = useRef(0);
  const confirmedVersion = useRef<number | null>(null);
  const selectedFromDevice = useRef(false);
  const labelEditedSinceSelection = useRef(false);
  // True while the description is one this picker's address lookup produced, so a later lookup may replace it.
  const labelFromLookup = useRef(false);
  const [point, setPoint] = useState<MapPoint | null>(
    initial && isGeographicCoordinates(initial) ? initial : null,
  );
  const currentPoint = useRef(point);
  currentPoint.current = point;
  const [mapOpen, setMapOpen] = useState(presentation === "full");
  const [mapAttempt, setMapAttempt] = useState(0);
  const [label, setLabel] = useState(initialLabel ?? "");
  const { t: translateMap } = useHoomaTranslation("maps");
  const [search, setSearch] = useState(prefillSearch ? (initialLabel ?? "") : "");
  const [pending, setPending] = useState<"search" | "gps" | "address" | null>(null);
  const [results, setResults] = useState<readonly LocationSearchResult[]>([]);
  const [automaticAddress, setAutomaticAddress] = useState(
    automaticAddressByDefault && !!lookupAddress,
  );
  const [mapReady, setMapReady] = useState(false);
  // The device-location session is created in an effect; the GPS action is offered only once it exists.
  const [deviceReady, setDeviceReady] = useState(false);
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
  function selectPoint(next: MapPoint, candidateLabel?: string, deviceFix = false) {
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
    selectedFromDevice.current = deviceFix;
    currentPoint.current = normalized;
    syncMarker(normalized);
    setPending(null);
    setPoint(normalized);
    setResults([]);
    setError("");
    const moved = !point || point.latitude !== normalized.latitude || point.longitude !== longitude;
    const preserveEditedLabel = labelEditedSinceSelection.current && (!point || pending === "gps");
    // A description the user typed, saved or chose from a search result is kept on a pin move when the caller
    // asks for it; automatic lookup only replaces descriptions it produced itself or an empty one.
    const keepNamedLabel = preserveLabelOnMove && !!label.trim() && !labelFromLookup.current;
    // A device-acquired position is the user's private location until they choose to use it, so it is never
    // sent to the geocoder automatically; the explicit address action remains available for it.
    const resolveAutomatically = !localOnly && automaticAddress && !keepNamedLabel && !deviceFix;
    if (candidateLabel !== undefined) {
      labelFromLookup.current = false;
      setLabel(candidateLabel.trim());
    } else if (
      moved &&
      !preserveEditedLabel &&
      (resolveAutomatically || labelFromLookup.current || (point && !preserveLabelOnMove))
    ) {
      labelFromLookup.current = false;
      // A description of a saved/search-selected private point cannot silently
      // become the description of a different point unless the user entered a
      // new description while an asynchronous selection was pending.
      setLabel("");
    }
    labelEditedSinceSelection.current = false;
    if (candidateLabel === undefined && resolveAutomatically && moved && !preserveEditedLabel) {
      void findAddress(normalized);
    }
  }

  useEffect(() => {
    selectRef.current = selectPoint;
  });

  useEffect(() => {
    activeRef.current = true;
    const session = createDeviceLocationSession(createDeviceLocation());
    deviceLocation.current = session;
    setDeviceReady(true);
    const stopObserving = session.subscribePermission(() => {
      const permission = session.getPermission();
      if (!selectedFromDevice.current || (permission !== "DENIED" && permission !== "PROMPT"))
        return;
      selectedFromDevice.current = false;
      invalidateSelection();
      currentPoint.current = null;
      markerRef.current?.remove?.();
      markerRef.current = null;
      setPoint(null);
      setLabel("");
      setPending(null);
      setError(
        localOnly
          ? "Location permission changed. Choose a map point or allow location access."
          : "Location permission changed. Search for an address or choose a map point.",
      );
    });
    return () => {
      stopObserving();
      invalidateSelection();
      session.dispose();
      deviceLocation.current = null;
      activeRef.current = false;
      setDeviceReady(false);
    };
  }, [localOnly]);

  useEffect(() => {
    const node = container.current;
    if (!mapOpen || !node) return;
    let map: MapLibreMap | null = null;
    setMapError("");
    setMapReady(false);

    function release() {
      markerRef.current?.remove?.();
      markerRef.current = null;
      mapRef.current = null;
      const previous = map;
      map = null;
      previous?.remove();
    }

    function fail() {
      release();
      setMapReady(false);
      setMapError(
        localOnly
          ? "Map unavailable. You can still use GPS."
          : "Map unavailable. You can still search for an address or use GPS.",
      );
    }

    try {
      const position = currentPoint.current;
      map = new MapLibreMap({
        ...osmMapOptions,
        container: node,
        style: localOnly ? tileFreeRouteStyle : osmRasterStyle,
        center: position ? toGeoJsonPosition(position) : [0, 0],
        zoom: position ? 14 : 1,
      });
      const activeMap = map;
      mapRef.current = activeMap;
      activeMap.addControl(new NavigationControl({ showCompass: false }), "top-right");
      observeOsmMapFailure(activeMap, () => {
        if (map === activeMap) fail();
      });
      activeMap.on("click", (event) => {
        if (map === activeMap)
          selectRef.current?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
      });
      if (position) syncMarker(position);
      setMapReady(true);
    } catch {
      fail();
    }
    return release;
  }, [localOnly, mapAttempt, mapOpen]);

  function syncMarker(point: MapPoint) {
    const map = mapRef.current;
    if (!map) return;
    const position = toGeoJsonPosition(point);
    if (!markerRef.current) {
      const marker = new Marker({ draggable: true }).setLngLat(position).addTo(map);
      markerRef.current = marker;
      marker.on("dragend", () => {
        if (markerRef.current !== marker) return;
        const next = marker.getLngLat();
        selectRef.current?.({ longitude: next.lng, latitude: next.lat });
      });
    } else markerRef.current.setLngLat(position);
  }

  async function findLocations() {
    const query = search.trim();
    if (localOnly || !searchLocations || !activeRef.current || !query || pending === "search")
      return;
    setError("");
    setResults([]);
    setPending("search");
    const version = invalidateSelection();
    const controller = new AbortController();
    selectionRequest.current = controller;
    try {
      const matches = await searchLocations(query, controller.signal);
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
      if (activeRef.current && version === selectionVersion.current) {
        selectionRequest.current = null;
        setPending(null);
      }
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
      {
        freshness: presentation === "gps-first" ? "FRESH_REQUIRED" : "RECENT_ALLOWED",
        highAccuracy: true,
        maximumAgeMs: presentation === "gps-first" ? 0 : 60_000,
        timeoutMs: 10_000,
      },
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
            ? localOnly
              ? "Unable to read your location. Allow location access or choose a map point."
              : "Unable to read your location. Allow location access, or search or select a point."
            : localOnly
              ? "Unable to read your current location. Choose a map point."
              : "Unable to read your current location. Choose a map point or search for an address.",
      );
      return;
    }
    const next = result.location.coordinates;
    selectRef.current?.(next, undefined, true);
    mapRef.current?.flyTo({ center: toGeoJsonPosition(next), zoom: 16 });
  }

  async function findAddress(next: MapPoint) {
    if (localOnly || !activeRef.current || !lookupAddress) return;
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
        labelFromLookup.current = true;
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

  const gpsAction = (
    <button
      type="button"
      className="osm-location-picker__button"
      disabled={pending === "gps" || !deviceReady}
      onClick={() => void useCurrentLocation()}
    >
      Use current location
    </button>
  );

  return (
    <div className="osm-location-picker">
      <p>
        {localOnly
          ? "Street maps and address search are unavailable for this private point. Use GPS or choose a point on the blank map, then confirm."
          : presentation === "gps-first"
            ? "Use a fresh device location, then confirm the point and description. You can also search for an address."
            : "Choose a map point, use GPS, or search for an address. Then confirm the location and description."}
      </p>
      {presentation === "gps-first" ? gpsAction : null}
      {!localOnly && searchLocations ? (
        <div className="osm-location-picker__search">
          <label className="osm-location-picker__field">
            <span>{translateMap("addressOrPlace")}</span>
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
            {translateMap("search")}
          </button>
        </div>
      ) : null}
      {!localOnly && results.length ? (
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
                {"canonicalPlace" in result
                  ? `${result.canonicalPlace.name} · ${result.label}`
                  : result.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {presentation !== "full" ? (
        <button
          type="button"
          className="osm-location-picker__button"
          aria-expanded={mapOpen}
          onClick={() => {
            setMapReady(false);
            setMapError("");
            setMapOpen((open) => !open);
          }}
        >
          {mapOpen ? translateMap("hideMap") : translateMap("showMap")}
        </button>
      ) : null}
      {mapOpen ? (
        <div
          className="osm-map-canvas"
          ref={container}
          hidden={Boolean(mapError)}
          role="region"
          aria-label={translateMap("chooseOnMap")}
        />
      ) : null}
      {mapError ? (
        <div className="osm-map-recovery">
          <p role="alert">{mapError}</p>
          <button
            type="button"
            className="osm-location-picker__button"
            onClick={() => {
              setMapError("");
              setMapAttempt((attempt) => attempt + 1);
            }}
          >
            Retry map
          </button>
        </div>
      ) : null}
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
            labelFromLookup.current = false;
            setLabel(event.target.value);
          }}
        />
      </label>
      {!localOnly && lookupAddress ? (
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
        {presentation !== "gps-first" ? gpsAction : null}
        <button
          type="button"
          className="osm-location-picker__button"
          disabled={!mapReady}
          onClick={() => {
            const center = mapRef.current?.getCenter();
            if (center) selectRef.current?.({ latitude: center.lat, longitude: center.lng });
          }}
        >
          {translateMap("selectMapCenter")}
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
          {translateMap("confirmLocation")}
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
          {translateMap("cancel")}
        </button>
      </div>
    </div>
  );
}
