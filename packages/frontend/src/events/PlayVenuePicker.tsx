import "./play-form.css";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { useRef, useState, type ReactNode } from "react";
import { matchesPlaceQuery } from "../places/place-discovery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";
import { PinIcon, PitchIcon } from "./PlayIcons";
import { PlayManualVenueFields } from "./PlayManualVenueFields";
import type { ManualVenue } from "./play-manual-venue";
import "./play-venue.css";

type VenueChoice = { kind: "PITCH"; id: string } | { kind: "MANUAL" } | { kind: "EXTRA" };

export function PlayVenuePicker({
  pitches,
  initialPlaceId,
  initialPlaceName,
  initialManualVenue,
  optional = false,
  extra,
}: {
  readonly pitches: readonly PublicPitch[];
  readonly initialPlaceId: string;
  /** Names the initial pitch while the list loads, or once the list no longer holds it. */
  readonly initialPlaceName?: string | undefined;
  readonly initialManualVenue?:
    (Omit<ManualVenue, "pin"> & { readonly pin?: ManualVenue["pin"] }) | undefined;
  /** The venue may be left open. */
  readonly optional?: boolean;
  /** A third kind of venue, with its own fields. */
  readonly extra?: {
    readonly label: string;
    readonly children: ReactNode;
    /** The venue already saved is of this kind. */
    readonly initial?: boolean;
  };
}) {
  const { t } = useHoomaTranslation("play");
  const [manualVenue, setManualVenue] = useState<ManualVenue>({
    name: initialManualVenue?.name ?? "",
    address: initialManualVenue?.address ?? "",
    pin: initialManualVenue?.pin ?? null,
    city: initialManualVenue?.city ?? null,
    countryCode: initialManualVenue?.countryCode ?? null,
  });
  const [choice, setChoice] = useState<VenueChoice | undefined>(
    extra?.initial
      ? { kind: "EXTRA" }
      : initialManualVenue || !initialPlaceId
        ? { kind: "MANUAL" }
        : undefined,
  );
  const [query, setQuery] = useState("");
  // The pitch stays chosen while the other tab is looked at.
  const [picked, setPicked] = useState(initialPlaceId);
  const dropdown = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const manual = choice?.kind === "MANUAL";
  const other = choice?.kind === "EXTRA";
  const onPitch = !manual && !other;
  const pitchId = choice?.kind === "PITCH" ? choice.id : picked;
  const listed = onPitch ? pitches.find(({ place }) => place.id === pitchId)?.place : undefined;
  const selected =
    listed ??
    (onPitch && initialPlaceName && pitchId === initialPlaceId
      ? { id: initialPlaceId, name: initialPlaceName }
      : null);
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
          aria-pressed={onPitch}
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
        {extra ? (
          <button
            type="button"
            className="play-option"
            aria-pressed={other}
            onClick={() => choose({ kind: "EXTRA" })}
          >
            <span dir="auto">{extra.label}</span>
          </button>
        ) : null}
      </div>
      {onPitch ? (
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
      ) : null}
      {/* A pitch tab with no pitch holds Next, like any other missing answer. */}
      {onPitch && !selected && !optional ? (
        <input className="play-hidden" required value="" onChange={() => {}} tabIndex={-1} />
      ) : null}
      {selected ? (
        <>
          <input type="hidden" name="placeId" value={selected.id} />
          {listed && hasMapCoordinates(listed) ? (
            <div>
              <PlaceLocationMap
                key={listed.id}
                place={listed}
                onDemand
                markerSrc="/brand/map-pin-play-venue.svg"
              />
              <a
                className="hooma-outline-control hooma-action"
                href={openStreetMapHref(listed)}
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
        <PlayManualVenueFields value={manualVenue} onChange={setManualVenue} optional={optional} />
      ) : null}
      {other ? extra?.children : null}
    </div>
  );
}
