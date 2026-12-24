import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./osm-raster-map.css";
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
import { OsmCredit } from "./OsmCredit";
import { osmMapOptions, osmRasterStyle, tileFreeRouteStyle } from "./osm-raster-style";

/** The server paces provider requests about one second apart; typing faster than that must not queue. */
const AUTO_SEARCH_DELAY_MS = 1_000;
const AUTO_SEARCH_MIN_LENGTH = 3;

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
  addressField,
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
  /**
   * One input for everything: typing searches, and a chosen result, a map tap or GPS applies at once
   * through `onConfirm` (an empty label means no address is known). No description or confirm step.
   */
  readonly addressField?: {
    /** Shown in the sheet under the address: the caller's own venue fields. */
    readonly children?: ReactNode;
    readonly name: string;
    readonly label: string;
    readonly placeholder: string;
    readonly value: string;
    readonly required: boolean;
    readonly onType: (value: string) => void;
    readonly text: {
      readonly searching: string;
      readonly locating: string;
      readonly lookingUp: string;
      readonly noResults: string;
      readonly locationFailed: string;
      readonly useCurrentLocation: string;
    };
  };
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
  const autoSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const findLocationsRef = useRef<(() => Promise<void>) | null>(null);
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

  function cancelAutoSearch() {
    if (autoSearchTimer.current !== null) clearTimeout(autoSearchTimer.current);
    autoSearchTimer.current = null;
  }

  /** Search while typing: one request after the typing pauses; prefilled text never starts one. */
  function scheduleAutoSearch(value: string) {
    if (value.trim().length < AUTO_SEARCH_MIN_LENGTH) return;
    autoSearchTimer.current = setTimeout(() => {
      autoSearchTimer.current = null;
      void findLocationsRef.current?.();
    }, AUTO_SEARCH_DELAY_MS);
  }

  function invalidateSelection() {
    cancelAutoSearch();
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
    const resolveAutomatically = addressField
      ? candidateLabel === undefined && !!lookupAddress
      : !localOnly && automaticAddress && !keepNamedLabel && !deviceFix;
    if (addressField) {
      onConfirm(normalized, candidateLabel?.trim().slice(0, labelMaxLength) ?? "");
      if (resolveAutomatically) void findAddress(normalized);
      return;
    }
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
      // A touch-first address map is pinched, not stepped.
      if (!addressField)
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

  // Open the map where the device is. It only moves the view: the person still chooses the point.
  useEffect(() => {
    const session = deviceLocation.current;
    if (!mapReady || !session || currentPoint.current) return;
    const controller = new AbortController();
    const version = selectionVersion.current;
    void session
      .acquire(
        {
          freshness: "RECENT_ALLOWED",
          highAccuracy: false,
          maximumAgeMs: 300_000,
          timeoutMs: 10_000,
        },
        controller.signal,
      )
      .then((result) => {
        if (!result.ok || controller.signal.aborted) return;
        if (version !== selectionVersion.current || currentPoint.current) return;
        mapRef.current?.jumpTo?.({
          center: toGeoJsonPosition(result.location.coordinates),
          zoom: 14,
        });
      });
    return () => controller.abort();
  }, [mapReady]);

  // The pin carries its address, so the words move with it.
  const pinLabel = addressField?.value ?? "";
  useEffect(() => {
    const pin = markerRef.current?.getElement?.();
    if (pin) pin.dataset.label = pinLabel;
  }, [mapReady, pinLabel, point]);

  function syncMarker(point: MapPoint) {
    const map = mapRef.current;
    if (!map) return;
    const position = toGeoJsonPosition(point);
    if (!markerRef.current) {
      const marker = new Marker({
        draggable: true,
        ...(addressField && { color: "currentColor", scale: 1.3 }),
      })
        .setLngLat(position)
        .addTo(map);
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
      if (!matches.length)
        setError(
          addressField?.text.noResults ?? "No locations found. Try a more specific address.",
        );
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

  useEffect(() => {
    findLocationsRef.current = findLocations;
  });
  useEffect(() => cancelAutoSearch, []);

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
      if (addressField) return setError(addressField.text.locationFailed);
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
      if (addressField) {
        const found = typeof match?.label === "string" ? match.label.trim() : "";
        if (found) onConfirm(next, found.slice(0, labelMaxLength));
      } else if (match && typeof match.label === "string" && match.label.trim()) {
        setLabel(match.label.trim().slice(0, labelMaxLength));
        labelEditedSinceSelection.current = false;
        labelFromLookup.current = true;
      } else setError("No address found for this point. You can enter a description.");
    } catch (reason) {
      if (activeRef.current && version === selectionVersion.current) {
        // In single-field mode the pin is already set and the organizer can type the address.
        if (!addressField)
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

  function typeQuery(value: string) {
    invalidateSelection();
    setSearch(value);
    setResults([]);
    setPending(null);
    setError("");
    scheduleAutoSearch(value);
  }

  function searchOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void findLocations();
  }

  function clearPoint() {
    currentPoint.current = null;
    markerRef.current?.remove?.();
    markerRef.current = null;
    setPoint(null);
  }

  // In single-field mode the form owns the pin: when it drops it, the marker goes too.
  useEffect(() => {
    if (addressField && !initial) clearPoint();
  }, [initial === null]);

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

  const resultList = (
    <>
      {!localOnly && results.length ? (
        <ul className={addressField ? "osm-address__results" : "osm-location-picker__results"}>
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
    </>
  );

  const credit = mapOpen && !mapError && !localOnly ? <OsmCredit /> : null;
  const mapView = (
    <>
      {mapOpen ? (
        <div
          className="osm-map-canvas"
          ref={container}
          hidden={Boolean(mapError)}
          role="region"
          aria-label="Choose location on map"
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
    </>
  );

  if (addressField) {
    const { text } = addressField;
    return (
      <div className="osm-address">
        <div className="osm-address__map">{mapView}</div>
        <div className="osm-address__sheet">
          {credit}
          <label className="osm-address__query">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
            <input
              className="osm-address__input"
              aria-label={addressField.label}
              name={addressField.name}
              required={addressField.required}
              autoComplete="off"
              maxLength={labelMaxLength}
              placeholder={addressField.placeholder}
              value={addressField.value}
              onChange={(event) => {
                typeQuery(event.target.value);
                addressField.onType(event.target.value);
              }}
              onFocus={(event) => event.target.select()}
              onKeyDown={searchOnEnter}
            />
          </label>
          {resultList}
          <button
            type="button"
            className="osm-address__locate"
            disabled={pending === "gps" || !deviceReady}
            onClick={() => void useCurrentLocation()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 3 3 10.5l7.5 3L13.5 21z" />
            </svg>
            {text.useCurrentLocation}
          </button>
          {pending ? (
            <p role="status">
              {pending === "search"
                ? text.searching
                : pending === "gps"
                  ? text.locating
                  : text.lookingUp}
            </p>
          ) : null}
          {error ? <p role="alert">{error}</p> : null}
          {addressField.children}
        </div>
      </div>
    );
  }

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
            <span>Address or place</span>
            <input
              value={search}
              maxLength={200}
              onChange={(event) => typeQuery(event.target.value)}
              onKeyDown={searchOnEnter}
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
      ) : null}
      {resultList}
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
          {mapOpen ? "Hide map" : "Show map"}
        </button>
      ) : null}
      {mapView}
      {credit}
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
