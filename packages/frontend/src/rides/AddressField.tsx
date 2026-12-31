import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { reverseLocation, searchLocations } from "../maps/location-api";
import { useAddressSearch } from "../maps/use-address-search";
import { placeLabel } from "./RideApprovedPlaceSelect";
import { rideAreaFromCandidate } from "./ride-area-label";
import { useHoomaTranslation } from "@hooma/ui";

const OsmLocationPicker = lazyWithReload(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

const PLACEHOLDER = "Address or place name";
const SEARCH_UNAVAILABLE = "Address search is unavailable. Choose a point on the map.";
const NO_RESULTS = "No address found. Try other words, or choose the point on the map.";

/** What a point is called until its address is known. */
const coordinatesLabel = ({ latitude, longitude }: GeographicCoordinates) =>
  `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

/**
 * The one address box of every Ride form. Typing lists the matching HOOMA places and addresses;
 * MAP opens the same box with its map, where a tap, a result or the device position applies at once.
 */
export function AddressField({
  label,
  text,
  location,
  near,
  onTextChange,
  onLocationConfirm,
  places = [],
  onSelectPlace,
  showMap = true,
  required = true,
  maxLength = 160,
  keepTypedName = true,
  showResolvedArea = false,
}: {
  readonly label: string;
  readonly text: string;
  readonly location: GeographicCoordinates | null | undefined;
  /** A known point of the same Ride, where an empty map opens. */
  readonly near?: GeographicCoordinates | null | undefined;
  readonly onTextChange: (value: string) => void;
  /** A tapped point arrives twice: at once, then again with its address when that is known. */
  readonly onLocationConfirm: (
    point: GeographicCoordinates,
    label: string,
    candidate?: GeographicLocationCandidate | null,
  ) => void;
  readonly places?: readonly PublicPlaceSummary[];
  readonly onSelectPlace?: (place: PublicPlaceSummary) => void;
  readonly showMap?: boolean;
  readonly required?: boolean;
  readonly maxLength?: number;
  /** A name the member typed stays when they set its point; otherwise the point's address replaces it. */
  readonly keepTypedName?: boolean;
  /** Show the resolved city/country privately while editing a destination. */
  readonly showResolvedArea?: boolean;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const { language } = useHoomaTranslation("common");
  const [resolvedArea, setResolvedArea] = useState("");
  const savedName = useRef<{ point: GeographicCoordinates; label: string } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const namedByMap = useRef(false);
  const areaRequest = useRef<AbortController | null>(null);
  const rawMapPoint = useRef<GeographicCoordinates | null>(null);
  useEffect(() => () => areaRequest.current?.abort(), []);
  const search = useCallback(
    (query: string, signal: AbortSignal) => searchLocations(transport, query, signal),
    [transport],
  );
  const searchFailed = (reason: unknown) => protectedError(reason, SEARCH_UNAVAILABLE);
  const addresses = useAddressSearch(search, { noResults: NO_RESULTS, failed: searchFailed });
  const query = text.trim().toLowerCase();
  const matches = places
    .filter((place) => !query || placeLabel(place).toLowerCase().includes(query))
    .slice(0, 6);
  const keepsName = keepTypedName && query !== "" && !namedByMap.current;

  function cancelAreaLookup() {
    areaRequest.current?.abort();
    areaRequest.current = null;
    rawMapPoint.current = null;
  }

  function type(value: string) {
    cancelAreaLookup();
    namedByMap.current = false;
    savedName.current = null;
    setResolvedArea("");
    onTextChange(value);
  }

  function choose(
    point: GeographicCoordinates,
    found: string,
    candidate?: GeographicLocationCandidate | null,
  ) {
    const spot = { latitude: point.latitude, longitude: point.longitude };
    areaRequest.current?.abort();
    areaRequest.current = null;
    const raw = rawMapPoint.current;
    const alreadyResolving = raw?.latitude === spot.latitude && raw.longitude === spot.longitude;
    rawMapPoint.current = !candidate && !found ? spot : null;
    const area = rideAreaFromCandidate(candidate, language);
    if (showResolvedArea) setResolvedArea(area);
    if (!found && keepsName) {
      if (showResolvedArea) savedName.current = { point: spot, label: text.trim() };
      return onLocationConfirm(spot, text.trim(), candidate);
    }
    const retained = savedName.current;
    savedName.current = null;
    if (retained?.point.latitude === spot.latitude && retained.point.longitude === spot.longitude) {
      return onLocationConfirm(spot, retained.label, candidate);
    }
    namedByMap.current = true;
    const selectedLabel = found.slice(0, maxLength) || coordinatesLabel(spot);
    onLocationConfirm(spot, selectedLabel, candidate);

    // Some address search results have coordinates but no locality. Resolve only those choices;
    // map taps already have their own reverse lookup, and approved Places own their geography.
    if (
      candidate &&
      !("canonicalPlace" in candidate) &&
      !area &&
      !alreadyResolving &&
      (!keepTypedName || showResolvedArea)
    ) {
      const controller = new AbortController();
      areaRequest.current = controller;
      void reverseLocation(transport, spot, controller.signal)
        .then((resolved) => {
          if (controller.signal.aborted || areaRequest.current !== controller) return;
          const resolvedLabel = rideAreaFromCandidate(resolved, language);
          if (!resolvedLabel) return;
          if (showResolvedArea) setResolvedArea(resolvedLabel);
          onLocationConfirm(spot, selectedLabel, resolved);
        })
        .catch(() => {
          // The selected private point remains valid; the public area can be entered manually.
        });
    }
  }

  function close() {
    setSuggesting(false);
    addresses.reset();
  }

  if (mapOpen && showMap) {
    return (
      <div className="ride-address-field">
        <p className="ride-address-field__label">{label}</p>
        <Suspense fallback={<p role="status">Loading map…</p>}>
          <OsmLocationPicker
            initial={location ?? null}
            near={near ?? null}
            labelMaxLength={maxLength}
            searchLocations={search}
            {...(keepsName && !showResolvedArea
              ? {}
              : {
                  lookupAddress: (point: GeographicCoordinates, signal: AbortSignal) =>
                    reverseLocation(transport, point, signal),
                })}
            searchErrorMessage={searchFailed}
            onConfirm={choose}
            onCancel={() => setMapOpen(false)}
            addressField={{
              name: "address",
              label,
              placeholder: PLACEHOLDER,
              value: text,
              required,
              onType: type,
              text: {
                searching: "Searching…",
                locating: "Getting your location…",
                lookingUp: "Looking up the address…",
                noResults: NO_RESULTS,
                locationFailed: "Your location could not be read. Choose the point on the map.",
                useCurrentLocation: "Use my location",
              },
              children: (
                <>
                  {showResolvedArea && resolvedArea ? <small>{resolvedArea}</small> : null}
                  <button type="button" className="ride-button" onClick={() => setMapOpen(false)}>
                    Hide map
                  </button>
                </>
              ),
            }}
          />
        </Suspense>
      </div>
    );
  }

  const listed = suggesting && (matches.length > 0 || addresses.results.length > 0);
  return (
    <div
      className="ride-address-field"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSuggesting(false);
      }}
    >
      <label className="play-field">
        <span>{label}</span>
        <div className="ride-address-field__row">
          <input
            className="play-input"
            value={text}
            maxLength={maxLength}
            autoComplete="off"
            onFocus={() => setSuggesting(true)}
            onChange={(event) => {
              setSuggesting(true);
              type(event.target.value);
              addresses.type(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSuggesting(false);
            }}
            placeholder={PLACEHOLDER}
            required={required}
          />
          {showMap ? (
            <button
              type="button"
              className="ride-button ride-address-field__map"
              onClick={() => {
                close();
                cancelAreaLookup();
                setMapOpen(true);
              }}
            >
              MAP
            </button>
          ) : null}
        </div>
      </label>
      {listed ? (
        // Keeps focus in the field until the choice is made, so the list does not close first.
        <div className="ride-suggestions" onMouseDown={(event) => event.preventDefault()}>
          {matches.length ? <p className="ride-heading">HOOMA Places</p> : null}
          {matches.map((place) => (
            <button
              type="button"
              className="ride-suggestion"
              key={place.id}
              onClick={() => {
                close();
                cancelAreaLookup();
                savedName.current = null;
                setResolvedArea("");
                onSelectPlace?.(place);
              }}
            >
              <strong>{place.name}</strong>
              <span>
                {[place.houma ?? place.city, "Approved place"].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}
          {addresses.results.length ? <p className="ride-heading">Addresses</p> : null}
          {addresses.results.map((result) => (
            <button
              type="button"
              className="ride-suggestion"
              key={`${result.latitude}:${result.longitude}:${result.label}`}
              onClick={() => {
                close();
                choose(result, result.label.trim(), result);
              }}
            >
              {result.label}
            </button>
          ))}
        </div>
      ) : null}
      {suggesting && addresses.searching ? <small role="status">Searching…</small> : null}
      {suggesting && addresses.error ? <small role="alert">{addresses.error}</small> : null}
      {showResolvedArea && resolvedArea && location ? <small>{resolvedArea}</small> : null}
      {showMap && location ? (
        <small>Point set on the map. Changing the text clears it.</small>
      ) : null}
    </div>
  );
}
