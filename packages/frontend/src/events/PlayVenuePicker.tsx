import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { useRef, useState } from "react";
import { matchesPlaceQuery } from "../places/place-discovery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";

type VenueChoice = { kind: "PITCH"; id: string } | { kind: "MANUAL" };

export function PlayVenuePicker({
  pitches,
  initialPlaceId,
  initialManualVenue,
}: {
  readonly pitches: readonly PublicPitch[];
  readonly initialPlaceId: string;
  readonly initialManualVenue?: { readonly name: string; readonly address: string } | undefined;
}) {
  const { t } = useHoomaTranslation("play");
  const [choice, setChoice] = useState<VenueChoice | undefined>(
    initialManualVenue ? { kind: "MANUAL" } : undefined,
  );
  const [query, setQuery] = useState("");
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const manual = choice?.kind === "MANUAL";
  const selected = manual
    ? null
    : (pitches.find(({ place }) => place.id === (choice?.id ?? initialPlaceId))?.place ?? null);
  const matchingPitches = pitches.filter(({ place }) => matchesPlaceQuery(place, query));

  function close() {
    if (dropdown.current) dropdown.current.open = false;
    setQuery("");
    trigger.current?.focus();
  }

  function choose(next: VenueChoice) {
    setChoice(next);
    close();
  }

  function switchToPitch() {
    setChoice(undefined);
    if (dropdown.current) dropdown.current.open = true;
  }

  return (
    <fieldset className="game-location-picker">
      <legend>{t("wherePlaying")}</legend>
      <p className="game-location-picker__intro">{t("playVenueRequired")}</p>
      <div className="game-location-picker__choice-row">
        <details
          className="game-location-picker__dropdown"
          hidden={manual}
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
          <div className="game-location-picker__menu">
            <input
              ref={search}
              className="hooma-touch-input"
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
            <div className="game-location-picker__results">
              {matchingPitches.slice(0, 12).map(({ place }) => (
                <button
                  key={place.id}
                  type="button"
                  className="game-location-picker__pitch-row"
                  aria-pressed={selected?.id === place.id}
                  onClick={() => choose({ kind: "PITCH", id: place.id })}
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
        <button
          type="button"
          className="game-location-picker__choice-control"
          hidden={manual}
          aria-pressed={manual}
          onClick={() => choose({ kind: "MANUAL" })}
        >
          <span dir="auto">{t("otherLocation")}</span>
        </button>
        {manual ? (
          <button
            type="button"
            className="game-location-picker__choice-control game-location-picker__switch"
            onClick={switchToPitch}
          >
            <span>HOOMA Pitch</span>
          </button>
        ) : null}
      </div>
      {selected ? (
        <>
          <input type="hidden" name="placeId" value={selected.id} />
          {hasMapCoordinates(selected) ? (
            <div>
              <PlaceLocationMap
                key={selected.id}
                place={selected}
                onDemand
                markerSrc="/brand/map-pin-play-venue.svg"
              />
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
              className="hooma-touch-input"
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
              className="hooma-touch-input"
              name="address"
              required
              maxLength={240}
              placeholder={t("addressHint")}
              defaultValue={initialManualVenue?.address}
            />
          </label>
          <small>{t("privateVenueNote")}</small>
        </div>
      ) : null}
    </fieldset>
  );
}
