import {
  locationSearchInputSchema,
  type GeographicLocationCandidate,
} from "@hooma/contracts/geolocation";
import { placeSuggestionSchema } from "@hooma/contracts/places";
import { Suspense, useMemo, useRef, useState } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import { useHoomaFrontend } from "../context";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import english from "@hooma/ui/profile-english";
import { VenueCountryField } from "../maps/VenueCountryField";
import { reverseLocation, searchLocations } from "../maps/location-api";
import { createPlacesApi } from "./api";
import { reconcilePlaceLocations } from "./place-discovery";
import { hasMapCoordinates } from "./place-map-location";

const OsmLocationPicker = lazyWithReload(() =>
  import("../maps/OsmLocationPicker").then((component) => ({
    default: component.OsmLocationPicker,
  })),
);

export type PlaceLocationDraft = {
  readonly address: string;
  readonly latitude: string;
  readonly longitude: string;
};

type Props = {
  readonly value: PlaceLocationDraft;
  readonly onChange: (draft: PlaceLocationDraft) => void;
  readonly city?: string | null;
  readonly countryCode?: string | null;
  readonly showCountry?: boolean;
  readonly houma?: string | null;
  readonly showCoordinates?: boolean;
  readonly autoFillGeography?: boolean;
  readonly preserveLabelOnMove?: boolean;
  readonly onGeographyChange?: (value: {
    city: string;
    countryCode: string;
    houma: string;
  }) => void;
  readonly labels?: Partial<{
    location: string;
    address: string;
    closePicker: string;
    chooseOnMap: string;
    closeGpsPicker: string;
    chooseGps: string;
    city: string;
    houma: string;
    locationHint: string;
    loadingLocationPicker: string;
    invalidAddress: string;
    locationSearchError: string;
  }>;
};

export function PlaceLocationFields({
  value,
  onChange,
  city,
  houma,
  countryCode,
  showCountry,
  showCoordinates = true,
  autoFillGeography = false,
  preserveLabelOnMove = true,
  onGeographyChange,
  labels,
}: Props) {
  const { t: profileText } = useHoomaTranslation("profile");
  const [country, setCountry] = useState(countryCode ?? "");
  const [mode, setMode] = useState<"full" | "gps-first" | null>(null);

  function edit(draft: PlaceLocationDraft) {
    setMode(null);
    onChange(draft);
  }

  return (
    <section className="hooma-form__section">
      <div className="hooma-form__section-heading">
        <span>02</span>
        <div>
          <h2>{labels?.location ?? "Location"}</h2>
          <p>
            {labels?.locationHint ??
              "Coordinates are optional. Changing the address clears the map point."}
          </p>
        </div>
      </div>
      <label className="hooma-field">
        <span>{labels?.address ?? "Address *"}</span>
        <input
          name="address"
          value={value.address}
          required
          minLength={3}
          maxLength={300}
          onChange={(event) => {
            const address = event.target.value;
            const changed = address.trim() !== value.address.trim();
            edit(
              changed
                ? { address, latitude: "", longitude: "" }
                : { ...value, address },
            );
            if (changed)
              onGeographyChange?.({ city: "", countryCode: "", houma: "" });
          }}
        />
      </label>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={mode === "full"}
        onClick={() =>
          setMode((current) => (current === "full" ? null : "full"))
        }
      >
        {mode === "full"
          ? (labels?.closePicker ?? "Close location picker")
          : (labels?.chooseOnMap ?? "Choose on map or search")}
      </button>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={mode === "gps-first"}
        onClick={() =>
          setMode((current) => (current === "gps-first" ? null : "gps-first"))
        }
      >
        {mode === "gps-first"
          ? (labels?.closeGpsPicker ?? "Close GPS-first picker")
          : (labels?.chooseGps ?? "Choose with GPS")}
      </button>
      {mode ? (
        <Suspense
          fallback={
            <p role="status">
              {labels?.loadingLocationPicker ?? "Loading location picker…"}
            </p>
          }
        >
          <PlaceMapPicker
            key={mode}
            presentation={mode}
            value={value}
            autoFillGeography={autoFillGeography}
            preserveLabelOnMove={preserveLabelOnMove}
            onConfirm={edit}
            onGeographyCandidate={(candidate) => {
              const geography = geographyFromCandidate(candidate);
              onGeographyChange?.(geography);
            }}
            onResolvedAddress={(point, address, candidate) => {
              onGeographyChange?.(geographyFromCandidate(candidate));
              onChange({
                address,
                latitude: String(Number(point.latitude.toFixed(7))),
                longitude: String(Number(point.longitude.toFixed(7))),
              });
            }}
            onCancel={() => setMode(null)}
          />
        </Suspense>
      ) : null}
      <div className="hooma-form__grid">
        <label className="hooma-field">
          <span>
            {labels?.city ??
              profileText("homeLocationCity", {
                defaultValue: english.homeLocationCity,
              })}
          </span>
          <input
            name="city"
            {...(onGeographyChange
              ? {
                  value: city ?? "",
                  onChange: (event) => {
                    setMode(null);
                    onGeographyChange({
                      city: event.currentTarget.value,
                      countryCode: countryCode ?? country,
                      houma: houma ?? "",
                    });
                  },
                }
              : { defaultValue: city ?? "" })}
            maxLength={100}
          />
        </label>
        {showCountry ? (
          <VenueCountryField
            value={onGeographyChange ? (countryCode ?? "") : country}
            onChange={(next) => {
              setMode(null);
              if (onGeographyChange) {
                onGeographyChange({
                  city: city ?? "",
                  countryCode: next,
                  houma: houma ?? "",
                });
              } else setCountry(next);
            }}
            name="countryCode"
          />
        ) : null}
        <label className="hooma-field">
          <span>{labels?.houma ?? "Houma"}</span>
          <input
            name="houma"
            {...(onGeographyChange
              ? {
                  value: houma ?? "",
                  onChange: (event) => {
                    setMode(null);
                    onGeographyChange({
                      city: city ?? "",
                      countryCode: countryCode ?? country,
                      houma: event.currentTarget.value,
                    });
                  },
                }
              : { defaultValue: houma ?? "" })}
          />
        </label>
      </div>
      {showCoordinates ? (
        <div className="hooma-form__grid">
          <label className="hooma-field">
            <span>
              Latitude <em>optional</em>
            </span>
            <input
              name="latitude"
              type="number"
              min="-90"
              max="90"
              step="any"
              value={value.latitude}
              onChange={(event) =>
                edit({ ...value, latitude: event.target.value })
              }
            />
          </label>
          <label className="hooma-field">
            <span>
              Longitude <em>optional</em>
            </span>
            <input
              name="longitude"
              type="number"
              min="-180"
              max="180"
              step="any"
              value={value.longitude}
              onChange={(event) =>
                edit({ ...value, longitude: event.target.value })
              }
            />
          </label>
        </div>
      ) : null}
    </section>
  );
}

function geographyFromCandidate(candidate: GeographicLocationCandidate | null) {
  if (!candidate) return { city: "", countryCode: "", houma: "" };
  if ("canonicalPlace" in candidate) {
    return {
      city: candidate.canonicalPlace.city ?? "",
      countryCode: candidate.canonicalPlace.countryCode ?? "",
      houma: candidate.canonicalPlace.houma ?? "",
    };
  }
  const address = candidate.external?.address;
  return {
    city: address?.locality ?? "",
    countryCode: address?.countryCode ?? "",
    houma: address?.neighborhood ?? "",
  };
}

function PlaceMapPicker({
  presentation,
  value,
  autoFillGeography,
  preserveLabelOnMove,
  onConfirm,
  onGeographyCandidate,
  onResolvedAddress,
  onCancel,
}: {
  readonly value: PlaceLocationDraft;
  readonly presentation: "full" | "gps-first";
  readonly autoFillGeography: boolean;
  readonly preserveLabelOnMove: boolean;
  readonly onConfirm: (draft: PlaceLocationDraft) => void;
  readonly onGeographyCandidate?: (
    candidate: GeographicLocationCandidate | null,
  ) => void;
  readonly onResolvedAddress?: (
    point: { latitude: number; longitude: number },
    address: string,
    candidate: GeographicLocationCandidate | null,
  ) => void;
  readonly onCancel: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const catalog = useRef<ReturnType<typeof placesApi.list> | null>(null);

  function loadCatalog() {
    if (catalog.current) return catalog.current;
    const attempt = placesApi.list();
    catalog.current = attempt;
    void attempt.catch(() => {
      if (catalog.current === attempt) catalog.current = null;
    });
    return attempt;
  }

  const [addressError, setAddressError] = useState("");
  const coordinates = {
    latitude: value.latitude.trim() ? Number(value.latitude) : null,
    longitude: value.longitude.trim() ? Number(value.longitude) : null,
  };
  return (
    <>
      <OsmLocationPicker
        presentation={presentation}
        initial={hasMapCoordinates(coordinates) ? coordinates : null}
        initialLabel={value.address}
        prefillSearch={
          locationSearchInputSchema.safeParse({ query: value.address }).success
        }
        preserveLabelOnMove={preserveLabelOnMove}
        labelMaxLength={300}
        searchLocations={async (query, signal) => {
          const [places, external] = await Promise.allSettled([
            loadCatalog(),
            searchLocations(transport, query, signal),
          ]);
          const matches = reconcilePlaceLocations(
            places.status === "fulfilled" ? places.value : [],
            query,
            external.status === "fulfilled" ? external.value : [],
          );
          if (external.status === "rejected" && !matches.length)
            throw external.reason;
          return matches;
        }}
        lookupAddress={(point, signal) =>
          reverseLocation(transport, point, signal)
        }
        searchErrorMessage={(error) =>
          protectedError(
            error,
            labels?.locationSearchError ??
              "Location search is temporarily unavailable",
          )
        }
        automaticAddressByDefault={autoFillGeography}
        lookupDeviceFix={autoFillGeography}
        onGeographicCandidate={
          autoFillGeography ? onGeographyCandidate : undefined
        }
        onResolvedAddress={
          autoFillGeography
            ? (point, address, candidate) =>
                onResolvedAddress?.(point, address, candidate)
            : undefined
        }
        onConfirm={(point, description) => {
          if (!description.trim()) {
            if (!autoFillGeography) {
              setAddressError(
                labels?.invalidAddress ??
                  "Enter an address between 3 and 300 characters.",
              );
              return;
            }
            onConfirm({
              address: "",
              latitude: String(Number(point.latitude.toFixed(7))),
              longitude: String(Number(point.longitude.toFixed(7))),
            });
            return;
          }
          const address =
            placeSuggestionSchema.shape.address.safeParse(description);
          if (!address.success) {
            setAddressError("Enter an address between 3 and 300 characters.");
            return;
          }
          onConfirm({
            address: address.data,
            latitude: String(Number(point.latitude.toFixed(7))),
            longitude: String(Number(point.longitude.toFixed(7))),
          });
        }}
        onCancel={onCancel}
      />
      {addressError ? <p role="alert">{addressError}</p> : null}
    </>
  );
}
