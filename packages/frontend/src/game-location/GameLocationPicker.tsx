import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";

import { matchesPlaceQuery } from "../places/place-discovery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";

type LocationMode = "none" | "pitch" | "manual";

export function GameLocationPicker({
  pitches,
  initialPlaceId = "",
  disabled = false,
  play = false,
  required = false,
  onCountryChange,
  onManualAddressChange,
}: {
  readonly pitches: readonly PublicPitch[];
  readonly initialPlaceId?: string;
  readonly disabled?: boolean;
  readonly play?: boolean;
  readonly required?: boolean;
  readonly onCountryChange?: (country: string | null) => void;
  readonly onManualAddressChange?: (address: string | null) => void;
}) {
  const { t: translatePlay } = useHoomaTranslation("play");
  const t = (key: string, fallback: string) =>
    play ? translatePlay(key, { defaultValue: fallback }) : fallback;
  const selectionEdited = useRef(false);
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  const [mode, setMode] = useState<LocationMode>("none");
  const [query, setQuery] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [selectedPlaceId, setSelectedPlaceId] = useState("");

  useEffect(() => {
    const form = fieldsetRef.current?.form;
    if (!form) return;
    const handleReset = () => {
      selectionEdited.current = true;
      setMode("none");
      setQuery("");
      setSelectedPlaceId("");
      setManualAddress("");
    };
    form.addEventListener("reset", handleReset);
    return () => form.removeEventListener("reset", handleReset);
  }, []);

  const filtered = useMemo(
    () => pitches.filter(({ place }) => matchesPlaceQuery(place, query)),
    [pitches, query],
  );

  const selected = pitches.find((pitch) => pitch.place.id === selectedPlaceId) ?? null;
  const selectedCountry = selected?.place.countryCode ?? null;
  // A new venue can share the same country code, but not the previous venue's override.
  useEffect(
    () => onCountryChange?.(selectedCountry),
    [onCountryChange, mode, selectedPlaceId, selectedCountry],
  );
  useEffect(() => {
    onManualAddressChange?.(mode === "manual" ? manualAddress : null);
  }, [manualAddress, mode, onManualAddressChange]);

  useEffect(() => {
    if (
      !selectionEdited.current &&
      initialPlaceId &&
      pitches.some((pitch) => pitch.place.id === initialPlaceId)
    ) {
      setMode("pitch");
      setSelectedPlaceId(initialPlaceId);
    }
  }, [initialPlaceId, pitches]);

  function chooseMode(nextMode: LocationMode) {
    selectionEdited.current = true;
    setMode(nextMode);
    if (nextMode !== "manual") setManualAddress("");
    if (nextMode !== "pitch") {
      setSelectedPlaceId("");
      setQuery("");
    }
  }

  return (
    <fieldset ref={fieldsetRef} className="game-location-picker" disabled={disabled}>
      <legend>
        <span>{t("wherePlaying", "Where are you playing?")}</span>
        {!required ? <small>{t("optional", "Optional")}</small> : null}
      </legend>
      <p className="game-location-picker__intro">
        {required
          ? t("playVenueRequired", "Choose a HOOMA Pitch or enter a venue name and address.")
          : t(
              "locationHelp",
              "Tag an approved HOOMA Pitch, add a one-off location, or leave the venue open for now.",
            )}
      </p>

      <div
        className="game-location-picker__choices"
        role="group"
        aria-label={t("locationType", "Game location type")}
      >
        <button
          className={mode === "pitch" ? "is-active" : ""}
          type="button"
          aria-pressed={mode === "pitch"}
          onClick={() => chooseMode("pitch")}
        >
          HOOMA Pitch
        </button>
        <button
          className={mode === "manual" ? "is-active" : ""}
          type="button"
          aria-pressed={mode === "manual"}
          onClick={() => chooseMode("manual")}
        >
          {t("otherLocation", "Other location")}
        </button>
        {mode !== "none" ? (
          <button
            className="game-location-picker__clear"
            type="button"
            onClick={() => chooseMode("none")}
          >
            {t("clear", "Clear")}
          </button>
        ) : null}
      </div>

      {mode === "pitch" ? (
        <div className="game-location-picker__pitch-mode">
          <label className="game-location-picker__search">
            <span>{t("searchPitches", "Search approved Pitches")}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("pitchSearchHint", "Pitch, city or houma")}
              autoComplete="off"
            />
          </label>
          <input type="hidden" name="placeId" value={selected?.place.id ?? ""} />
          {selected && hasMapCoordinates(selected.place) ? (
            <div>
              <PlaceLocationMap key={selected.place.id} place={selected.place} onDemand />
              <a
                className="hooma-outline-control hooma-action"
                href={openStreetMapHref(selected.place)}
                target="_blank"
                rel="noreferrer"
              >
                {t("viewOsm", "View on OpenStreetMap")}
              </a>
            </div>
          ) : null}

          {selected ? (
            <div className="game-location-picker__selected">
              {selected.place.imageUrl ? (
                <img src={selected.place.imageUrl} alt="" />
              ) : (
                <span className="game-location-picker__image-placeholder" aria-hidden="true">
                  ⚽
                </span>
              )}
              <div>
                <small>{t("selectedPitch", "Selected HOOMA Pitch")}</small>
                <strong>{selected.place.name}</strong>
                <span>
                  {[selected.place.city, selected.place.houma].filter(Boolean).join(" · ")}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  selectionEdited.current = true;
                  setSelectedPlaceId("");
                }}
              >
                {t("change", "Change")}
              </button>
            </div>
          ) : (
            <div className="game-location-picker__results">
              {filtered.length ? (
                filtered.slice(0, 12).map((pitch) => (
                  <button
                    key={pitch.place.id}
                    type="button"
                    className="game-location-picker__result"
                    onClick={() => {
                      selectionEdited.current = true;
                      setSelectedPlaceId(pitch.place.id);
                    }}
                  >
                    {pitch.place.imageUrl ? (
                      <img src={pitch.place.imageUrl} alt="" />
                    ) : (
                      <span>⚽</span>
                    )}
                    <span>
                      <strong>{pitch.place.name}</strong>
                      <small>
                        {[pitch.place.city, pitch.place.houma].filter(Boolean).join(" · ") ||
                          pitch.place.address}
                      </small>
                    </span>
                  </button>
                ))
              ) : (
                <p className="game-location-picker__empty">
                  {t("noMatchingPitch", "No approved HOOMA Pitch matches that search.")}
                </p>
              )}
            </div>
          )}
        </div>
      ) : null}

      {mode === "manual" ? (
        <div className="game-location-picker__manual">
          <label>
            <span>{t("locationName", "Location name")}</span>
            <input
              name="venueName"
              required={required}
              maxLength={120}
              placeholder={t("locationExample", "e.g. Municipal field")}
            />
          </label>
          <label>
            <span>{t("address", "Address")}</span>
            <input
              name="address"
              {...(onManualAddressChange && {
                value: manualAddress,
                onChange: (event: ChangeEvent<HTMLInputElement>) =>
                  setManualAddress(event.target.value),
              })}
              required={required}
              maxLength={240}
              placeholder={t("addressHint", "Street, area or meeting point")}
            />
          </label>
          <small>
            {t(
              "privateVenueNote",
              "This stays attached only to this game. It does not create a HOOMA Pitch listing.",
            )}
          </small>
        </div>
      ) : null}
    </fieldset>
  );
}
