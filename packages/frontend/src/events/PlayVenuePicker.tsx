import "./play-form.css";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { useRef, useState } from "react";
import { matchesPlaceQuery } from "../places/place-discovery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";
import { PinIcon, PitchIcon } from "./PlayIcons";
import { PlayManualVenueFields } from "./PlayManualVenueFields";
import type { ManualVenue } from "./play-manual-venue";
import "./play-venue.css";

type VenueChoice = { kind: "PITCH"; id: string } | { kind: "MANUAL" };

export function PlayVenuePicker({
  pitches,
  initialPlaceId,
  initialManualVenue,
}: {
  readonly pitches: readonly PublicPitch[];
  readonly initialPlaceId: string;
  readonly initialManualVenue?:
    | { readonly name: string; readonly address: string; readonly pin?: ManualVenue["pin"] }
    | undefined;
}) {
  const { t } = useHoomaTranslation("play");
  const [manualVenue, setManualVenue] = useState<ManualVenue>({
    name: initialManualVenue?.name ?? "",
    address: initialManualVenue?.address ?? "",
    pin: initialManualVenue?.pin ?? null,
  });
  const [choice, setChoice] = useState<VenueChoice | undefined>(
    initialManualVenue || !initialPlaceId ? { kind: "MANUAL" } : undefined,
  );
  const [query, setQuery] = useState("");
  // The pitch stays chosen while the other tab is looked at.
  const [picked, setPicked] = useState(initialPlaceId);
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const manual = choice?.kind === "MANUAL";
  const selected = manual
    ? null
    : (pitches.find(({ place }) => place.id === (choice?.id ?? picked))?.place ?? null);
  const matchingPitches = pitches.filter(({ place }) => matchesPlaceQuery(place, query));

  function close() {
    if (dropdown.current) dropdown.current.open = false;
    setQuery("");
    trigger.current?.focus();
  }

  function choose(next: VenueChoice) {
    setChoice(next);
    if (next.kind === "PITCH") setPicked(next.id);
    close();
  }

  return (
    <div
      className="play-venue"
      data-mode={manual ? "manual" : "pitch"}
      role="group"
      aria-label={t("wherePlaying")}
    >
      <div className="play-options play-options--switch">
        <button
          type="button"
          className="play-option"
          aria-pressed={!manual}
          onClick={() => setChoice(undefined)}
        >
          <PitchIcon />
          HOOMA Pitch
        </button>
        <button
          type="button"
          className="play-option"
          aria-pressed={manual}
          onClick={() => choose({ kind: "MANUAL" })}
        >
          <PinIcon />
          <span dir="auto">{t("otherLocation")}</span>
        </button>
      </div>
      {manual ? null : (
        <details
          className="play-venue__pitches"
          open={!selected}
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
            <span dir="auto">{selected?.name ?? t("searchPitches")}</span>
          </summary>
          <div className="play-venue__menu">
            <input
              ref={search}
              className="play-input"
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
            <div className="play-venue__results">
              {matchingPitches.slice(0, 12).map(({ place }) => (
                <button
                  key={place.id}
                  type="button"
                  className="play-venue__pitch"
                  aria-pressed={selected?.id === place.id}
                  onClick={() => choose({ kind: "PITCH", id: place.id })}
                >
                  <strong dir="auto">{place.name}</strong>
                  <small dir="auto">
                    {[place.city, place.houma].filter(Boolean).join(" · ") || place.address}
                  </small>
                </button>
              ))}
              {!matchingPitches.length ? <p className="play-hint">{t("noMatchingPitch")}</p> : null}
            </div>
          </div>
        </details>
      )}
      {/* A pitch tab with no pitch holds Next, like any other missing answer. */}
      {!manual && !selected ? (
        <input className="play-hidden" required value="" onChange={() => {}} tabIndex={-1} />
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
      {manual ? <PlayManualVenueFields value={manualVenue} onChange={setManualVenue} /> : null}
    </div>
  );
}
