import type { GeocodedLocation } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { reverseLocation, searchLocations } from "../maps/location-api";
import { matchesPlaceQuery } from "../places/place-discovery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";

const OsmLocationPicker = lazy(async () => ({
  default: (await import("../maps/OsmLocationPicker")).OsmLocationPicker,
}));

function withCountry(result: GeocodedLocation): GeocodedLocation {
  const label = result.label.trim();
  const country = result.external?.address.country?.trim();
  if (!country) return { ...result, label: label.slice(0, 240) };
  const suffix = `, ${country}`;
  const address =
    label.split(",").at(-1)?.trim().toLowerCase() === country.toLowerCase()
      ? label.slice(0, label.lastIndexOf(",") < 0 ? 0 : label.lastIndexOf(",")).trim()
      : label;
  return {
    ...result,
    label: address ? address.slice(0, 240 - suffix.length).trimEnd() + suffix : country,
  };
}

type VenueChoice = { kind: "PITCH"; id: string } | { kind: "MANUAL" };

export function PlayVenuePicker({
  pitches,
  initialPlaceId,
  allowManualVenue,
  initialManualVenue,
}: {
  readonly pitches: readonly PublicPitch[];
  readonly initialPlaceId: string;
  readonly allowManualVenue: boolean;
  readonly initialManualVenue?:
    | {
        readonly name: string;
        readonly address: string;
        readonly pin?: GeographicCoordinates | null;
      }
    | undefined;
}) {
  const { t } = useHoomaTranslation("play");
  const { transport, protectedError } = useHoomaFrontend();
  const manualLabelId = useId();
  const [manualAddress, setManualAddress] = useState(initialManualVenue?.address ?? "");
  const [manualPin, setManualPin] = useState<GeographicCoordinates | null>(
    initialManualVenue?.pin ?? null,
  );
  const [mapOpen, setMapOpen] = useState(false);
  const mapTrigger = useRef<HTMLButtonElement>(null);
  const [choice, setChoice] = useState<VenueChoice | undefined>(
    allowManualVenue && initialManualVenue ? { kind: "MANUAL" } : undefined,
  );
  const [query, setQuery] = useState("");
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const manualName = useRef<HTMLInputElement>(null);
  const focusManualName = useRef(false);
  const manual = allowManualVenue && choice?.kind === "MANUAL";
  const placeId = choice?.kind === "PITCH" ? choice.id : initialPlaceId;
  const selected = manual
    ? null
    : (pitches.find(({ place }) => place.id === placeId)?.place ?? null);
  const matchingPitches = pitches.filter(({ place }) => matchesPlaceQuery(place, query));

  useEffect(() => {
    if (manual && focusManualName.current) {
      focusManualName.current = false;
      manualName.current?.focus();
    }
  }, [manual]);

  function close({ restoreFocus = true } = {}) {
    if (dropdown.current) dropdown.current.open = false;
    setQuery("");
    if (restoreFocus) trigger.current?.focus();
  }

  function choosePitch(id: string) {
    setChoice({ kind: "PITCH", id });
    setMapOpen(false);
    setManualPin(null);
    close();
  }

  function chooseManual() {
    close({ restoreFocus: false });
    if (manual) {
      manualName.current?.focus();
      return;
    }
    focusManualName.current = true;
    setChoice({ kind: "MANUAL" });
  }

  return (
    <fieldset className="game-location-picker">
      <legend>{t("wherePlaying")}</legend>
      <div className="play-venue-picker__choices">
        <details
          className="play-venue-picker__dropdown"
          ref={dropdown}
          onToggle={(event) => {
            if (event.currentTarget.open) search.current?.focus();
            else setQuery("");
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
        >
          <summary className="game-location-picker__choice-control" ref={trigger}>
            <span>{selected?.name ?? "HOOMA Pitch"}</span>
          </summary>
          <div className="play-venue-picker__menu">
            <input
              ref={search}
              className="play-venue-picker__input"
              aria-label={t("searchPitches")}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              placeholder={t("pitchSearchHint")}
              autoComplete="off"
            />
            <div className="play-venue-picker__results">
              {matchingPitches.slice(0, 12).map(({ place }) => (
                <button
                  key={place.id}
                  type="button"
                  className="play-venue-picker__pitch"
                  aria-pressed={selected?.id === place.id}
                  onClick={() => choosePitch(place.id)}
                >
                  <strong dir="auto">{place.name}</strong>
                  <small dir="auto">
                    {[place.city, place.houma].filter(Boolean).join(" · ") || place.address}
                  </small>
                </button>
              ))}
              {!matchingPitches.length ? (
                <p className="game-location-picker__empty">{t("noMatchingPitch")}</p>
              ) : null}
            </div>
          </div>
        </details>
        {allowManualVenue ? (
          <button
            type="button"
            className="play-venue-picker__manual-choice game-location-picker__choice-control"
            aria-labelledby={manualLabelId}
            aria-describedby={`${manualLabelId}-hint`}
            aria-pressed={manual}
            onClick={chooseManual}
          >
            <span id={manualLabelId} dir="auto">
              {t("otherLocation")}
            </span>
          </button>
        ) : null}
      </div>
      {allowManualVenue ? (
        <small id={`${manualLabelId}-hint`} className="game-location-picker__intro" dir="auto">
          {t("otherLocationHint")}
        </small>
      ) : null}
      {selected ? (
        <>
          <input type="hidden" name="placeId" value={selected.id} />
          {hasMapCoordinates(selected) ? (
            <div>
              <PlaceLocationMap key={selected.id} place={selected} onDemand />
              <a
                className="hooma-outline-control hooma-action"
                href={openStreetMapHref(selected)}
                target="_blank"
                rel="noreferrer"
              >
                {t("viewOsm")}
              </a>
            </div>
          ) : null}
        </>
      ) : null}
      {manual ? (
        <div className="game-location-picker__manual">
          <label>
            <span>{t("locationName")}</span>
            <input
              ref={manualName}
              className="play-venue-picker__input"
              name="venueName"
              required
              maxLength={120}
              placeholder={t("locationExample")}
              defaultValue={initialManualVenue?.name}
            />
          </label>
          <label>
            <span>{t("address")}</span>
            <input
              className="play-venue-picker__input"
              name="address"
              required
              maxLength={240}
              placeholder={t("addressHint")}
              value={manualAddress}
              onChange={(event) => {
                setManualAddress(event.target.value);
                setManualPin(null);
              }}
            />
          </label>
          <div>
            <button
              ref={mapTrigger}
              type="button"
              className="hooma-touch-action"
              aria-expanded={mapOpen}
              onClick={() => setMapOpen(!mapOpen)}
            >
              {t(mapOpen ? "playVenueCloseMap" : "playVenueChooseOnMap")}
            </button>
            {manualPin ? (
              <>
                <input type="hidden" name="venueLatitude" value={manualPin.latitude} />
                <input type="hidden" name="venueLongitude" value={manualPin.longitude} />
                <button
                  type="button"
                  className="hooma-touch-action"
                  onClick={() => setManualPin(null)}
                >
                  {t("playVenueRemovePin")}
                </button>
              </>
            ) : null}
          </div>
          {mapOpen ? (
            <Suspense fallback={<p role="status">{t("loading")}</p>}>
              <OsmLocationPicker
                initial={manualPin}
                initialLabel={manualAddress}
                prefillSearch
                preserveLabelOnMove
                automaticAddressByDefault
                confirmLabel={t("playVenueUseSpot")}
                searchLocations={async (query, signal) =>
                  (await searchLocations(transport, query, signal)).map(withCountry)
                }
                lookupAddress={async (point, signal) => {
                  const result = await reverseLocation(transport, point, signal);
                  return result ? withCountry(result) : null;
                }}
                searchErrorMessage={(error) => protectedError(error, t("playVenueLookupFailed"))}
                onConfirm={(point, label) => {
                  setManualAddress(label);
                  setManualPin(point);
                  setMapOpen(false);
                  mapTrigger.current?.focus();
                }}
                onCancel={() => {
                  setMapOpen(false);
                  mapTrigger.current?.focus();
                }}
              />
            </Suspense>
          ) : null}
          <small>{t("privateVenueNote")}</small>
        </div>
      ) : null}
    </fieldset>
  );
}
