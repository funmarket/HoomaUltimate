import { locationSearchInputSchema } from "@hooma/contracts/geolocation";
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
};

export function PlaceLocationFields({
  value,
  onChange,
  city,
  houma,
  countryCode,
  showCountry,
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
          <h2>Location</h2>
          <p>Coordinates are optional. Changing the address clears the map point.</p>
        </div>
      </div>
      <label className="hooma-field">
        <span>Address *</span>
        <input
          name="address"
          value={value.address}
          required
          minLength={3}
          maxLength={300}
          onChange={(event) => {
            const address = event.target.value;
            edit(
              address.trim() === value.address.trim()
                ? { ...value, address }
                : { address, latitude: "", longitude: "" },
            );
          }}
        />
      </label>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={mode === "full"}
        onClick={() => setMode((current) => (current === "full" ? null : "full"))}
      >
        {mode === "full" ? "Close location picker" : "Choose on map or search"}
      </button>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={mode === "gps-first"}
        onClick={() => setMode((current) => (current === "gps-first" ? null : "gps-first"))}
      >
        {mode === "gps-first" ? "Close GPS-first picker" : "Choose with GPS"}
      </button>
      {mode ? (
        <Suspense fallback={<p role="status">Loading location picker…</p>}>
          <PlaceMapPicker
            key={mode}
            presentation={mode}
            value={value}
            onConfirm={edit}
            onCancel={() => setMode(null)}
          />
        </Suspense>
      ) : null}
      <div className="hooma-form__grid">
        <label className="hooma-field">
          <span>{profileText("homeLocationCity", { defaultValue: english.homeLocationCity })}</span>
          <input name="city" defaultValue={city ?? ""} maxLength={100} />
        </label>
        {showCountry ? (
          <VenueCountryField value={country} onChange={setCountry} name="countryCode" />
        ) : null}
        <label className="hooma-field">
          <span>Houma</span>
          <input name="houma" defaultValue={houma ?? ""} />
        </label>
      </div>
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
            onChange={(event) => edit({ ...value, latitude: event.target.value })}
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
            onChange={(event) => edit({ ...value, longitude: event.target.value })}
          />
        </label>
      </div>
    </section>
  );
}

function PlaceMapPicker({
  presentation,
  value,
  onConfirm,
  onCancel,
}: {
  readonly value: PlaceLocationDraft;
  readonly presentation: "full" | "gps-first";
  readonly onConfirm: (draft: PlaceLocationDraft) => void;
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
        prefillSearch={locationSearchInputSchema.safeParse({ query: value.address }).success}
        preserveLabelOnMove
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
          if (external.status === "rejected" && !matches.length) throw external.reason;
          return matches;
        }}
        lookupAddress={(point, signal) => reverseLocation(transport, point, signal)}
        searchErrorMessage={(error) =>
          protectedError(error, "Location search is temporarily unavailable")
        }
        onConfirm={(point, description) => {
          const address = placeSuggestionSchema.shape.address.safeParse(description);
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
