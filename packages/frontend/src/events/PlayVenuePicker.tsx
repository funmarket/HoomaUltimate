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
  const [pitchStarted, setPitchStarted] = useState(false);
  const showChooser = !choice && !initialPlaceId && !pitchStarted;
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const selected =
    choice?.kind === "MANUAL"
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

  return (
    <fieldset className="game-location-picker">
      <legend>{t("wherePlaying")}</legend>
      {showChooser ? (
        <div className="play-venue-picker__chooser">
          <p>{t("playVenueRequired")}</p>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => {
              setPitchStarted(true);
              if (dropdown.current) dropdown.current.open = true;
              search.current?.focus();
            }}
          >
            HOOMA Pitch
          </button>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            onClick={() => choose({ kind: "MANUAL" })}
          >
            {t("otherLocation")}
          </button>
        </div>
      ) : null}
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
        <summary ref={trigger}>
          <span>
            {selected?.name ?? (choice?.kind === "MANUAL" ? t("otherLocation") : "HOOMA Pitch")}
          </span>
        </summary>
        <div className="play-venue-picker__menu">
          <input
            ref={search}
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
          <div className="game-location-picker__results play-venue-picker__results">
            {matchingPitches.slice(0, 12).map(({ place }) => (
              <button
                key={place.id}
                type="button"
                className="game-location-picker__result"
                aria-pressed={selected?.id === place.id}
                onClick={() => choose({ kind: "PITCH", id: place.id })}
              >
                <span>
                  <strong>{place.name}</strong>
                  <small>
                    {[place.city, place.houma].filter(Boolean).join(" · ") || place.address}
                  </small>
                </span>
              </button>
            ))}
            {!matchingPitches.length ? (
              <p className="game-location-picker__empty">{t("noMatchingPitch")}</p>
            ) : null}
          </div>
        </div>
      </details>
      {!showChooser ? (
        <button
          type="button"
          className="play-venue-picker__other"
          aria-pressed={choice?.kind === "MANUAL"}
          onClick={() => choose({ kind: "MANUAL" })}
        >
          {t("otherLocation")}
        </button>
      ) : null}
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
      {choice?.kind === "MANUAL" ? (
        <div className="game-location-picker__manual">
          <label>
            <span>{t("locationName")}</span>
            <input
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
