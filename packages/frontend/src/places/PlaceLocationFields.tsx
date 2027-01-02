import {
  locationSearchInputSchema,
  type GeographicLocationCandidate,
} from "@hooma/contracts/geolocation";
import { placeSuggestionSchema } from "@hooma/contracts/places";
import { Suspense, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import { useHoomaFrontend } from "../context";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import english from "@hooma/ui/profile-english";
import { VenueCountryField } from "../maps/VenueCountryField";
import { geographyFromCandidate } from "../maps/venue-geography";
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
  /** A map point awaiting an address typed by the user. */
  readonly pinUnnamed?: boolean;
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
  /** Existing-place editors retain user-entered geography when no map point was chosen. */
  readonly preserveManualGeography?: boolean;
  /** Reuse the Create Match map-and-address sheet in a guided step. */
  readonly flow?: { readonly active: boolean; readonly children?: ReactNode };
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
  /** Draws the section without its card, number or hint, for a surface that already titles it. */
  readonly plain?: boolean;
  readonly numbered?: boolean;
  /** Folds latitude and longitude under this summary. */
  readonly collapsedCoordinates?: string;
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
  preserveManualGeography = false,
  flow,
  onGeographyChange,
  labels,
  plain = false,
  numbered = !plain,
  collapsedCoordinates,
}: Props) {
  const { t: profileText } = useHoomaTranslation("profile");
  const { t: playText } = useHoomaTranslation("play");
  const [country, setCountry] = useState(countryCode ?? "");
  const [mode, setMode] = useState<"full" | "gps-first" | null>(null);

  function edit(draft: PlaceLocationDraft) {
    setMode(null);
    onChange(draft);
  }

  function editAddress(address: string) {
    const changed = address.trim() !== value.address.trim();
    edit(
      changed && !value.pinUnnamed
        ? { address, latitude: "", longitude: "" }
        : { ...value, address },
    );
    if (
      changed &&
      !value.pinUnnamed &&
      (!preserveManualGeography || value.latitude.trim() || value.longitude.trim())
    ) {
      onGeographyChange?.({ city: "", countryCode: "", houma: "" });
    }
  }

  const fieldClass = flow ? "play-field" : "hooma-field";
  const geographyFields = (
    <>
      <label className={fieldClass}>
        <span>
          {labels?.city ??
            profileText("homeLocationCity", {
              defaultValue: english.homeLocationCity,
            })}
        </span>
        <input
          name="city"
          className={flow ? "play-input" : undefined}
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
          {...(flow ? { className: "play-field" } : {})}
        />
      ) : null}
      <label className={fieldClass}>
        <span>{labels?.houma ?? "Houma"}</span>
        <input
          name="houma"
          className={flow ? "play-input" : undefined}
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
    </>
  );

  if (flow) {
    const label = labels?.address ?? "Address *";
    const details = (
      <>
        {flow.children}
        {geographyFields}
      </>
    );
    const fallback = (
      <>
        <label className="play-field">
          <span>{label}</span>
          <input
            className="play-input"
            name="address"
            required
            minLength={3}
            maxLength={300}
            value={value.address}
            onChange={(event) => editAddress(event.currentTarget.value)}
          />
        </label>
        {details}
      </>
    );
    if (!flow.active) return fallback;
    return (
      <Suspense fallback={fallback}>
        <PlaceMapPicker
          presentation="full"
          value={value}
          autoFillGeography={autoFillGeography}
          preserveLabelOnMove={preserveLabelOnMove}
          labels={labels}
          flowAddressField={{
            name: "address",
            label,
            placeholder: playText("addressHint"),
            value: value.address,
            required: true,
            minLength: 3,
            onType: editAddress,
            text: {
              searching: playText("playVenueSearching"),
              locating: playText("playVenueLocating"),
              lookingUp: playText("playVenueLookingUp"),
              noResults: playText("playVenueNoResults"),
              locationFailed: playText("playVenueLocationFailed"),
              useCurrentLocation: playText("playVenueUseLocation"),
            },
            children: details,
          }}
          onConfirm={(draft, selected) => {
            if (selected) onGeographyChange?.(geographyFromCandidate(selected));
            edit(draft);
          }}
          onCancel={() => edit({ ...value, latitude: "", longitude: "", pinUnnamed: false })}
        />
      </Suspense>
    );
  }

  return (
    <section className={`hooma-form__section${plain ? " hooma-form__section--plain" : ""}`}>
      {plain && !labels?.location ? null : (
        <div className="hooma-form__section-heading">
          {numbered ? <span>02</span> : null}
          <div>
            <h2>{labels?.location ?? "Location"}</h2>
            {!numbered ? null : (
              <p>
                {labels?.locationHint ??
                  "Coordinates are optional. Changing the address clears the map point."}
              </p>
            )}
          </div>
        </div>
      )}
      <label className="hooma-field">
        <span>{labels?.address ?? "Address *"}</span>
        <input
          name="address"
          value={value.address}
          required
          minLength={3}
          maxLength={300}
          onChange={(event) => {
            editAddress(event.currentTarget.value);
          }}
        />
      </label>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={mode === "full"}
        onClick={() => setMode((current) => (current === "full" ? null : "full"))}
      >
        {mode === "full"
          ? (labels?.closePicker ?? "Close location picker")
          : (labels?.chooseOnMap ?? "Choose on map or search")}
      </button>
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={mode === "gps-first"}
        onClick={() => setMode((current) => (current === "gps-first" ? null : "gps-first"))}
      >
        {mode === "gps-first"
          ? (labels?.closeGpsPicker ?? "Close GPS-first picker")
          : (labels?.chooseGps ?? "Choose with GPS")}
      </button>
      {mode ? (
        <Suspense
          fallback={
            <p role="status">{labels?.loadingLocationPicker ?? "Loading location picker…"}</p>
          }
        >
          <PlaceMapPicker
            key={mode}
            presentation={mode}
            value={value}
            autoFillGeography={autoFillGeography}
            preserveLabelOnMove={preserveLabelOnMove}
            labels={labels}
            onConfirm={(draft, candidate) => {
              if (autoFillGeography && candidate !== undefined) {
                onGeographyChange?.(geographyFromCandidate(candidate));
              }
              edit(draft);
            }}
            onCancel={() => setMode(null)}
          />
        </Suspense>
      ) : null}
      <div className="hooma-form__grid">{geographyFields}</div>
      {showCoordinates ? (
        <Coordinates summary={collapsedCoordinates}>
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
        </Coordinates>
      ) : null}
    </section>
  );
}

function Coordinates({
  summary,
  children,
}: {
  readonly summary: string | undefined;
  readonly children: ReactNode;
}) {
  if (!summary) return <>{children}</>;
  return (
    <details className="hooma-form__advanced">
      <summary>{summary}</summary>
      {children}
    </details>
  );
}

export function PlaceMapPicker({
  presentation,
  value,
  autoFillGeography,
  preserveLabelOnMove,
  onConfirm,
  labels,
  onCancel,
  flowAddressField,
}: {
  readonly value: PlaceLocationDraft;
  readonly presentation: "full" | "gps-first";
  readonly flowAddressField?: ComponentProps<typeof OsmLocationPicker>["addressField"];
  readonly autoFillGeography: boolean;
  readonly preserveLabelOnMove: boolean;
  readonly labels?: Props["labels"];
  readonly onConfirm: (
    draft: PlaceLocationDraft,
    candidate?: GeographicLocationCandidate | null,
  ) => void;
  readonly onCancel: () => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const catalog = useRef<ReturnType<typeof placesApi.list> | null>(null);
  // The standalone picker owns a draft until Confirm; the embedded address sheet commits selections directly.
  const candidate = useRef<GeographicLocationCandidate | null | undefined>(undefined);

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
        {...(flowAddressField ? { addressField: flowAddressField } : {})}
        initial={hasMapCoordinates(coordinates) ? coordinates : null}
        initialLabel={value.address}
        prefillSearch={locationSearchInputSchema.safeParse({ query: value.address }).success}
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
          if (external.status === "rejected" && !matches.length) throw external.reason;
          return matches;
        }}
        lookupAddress={(point, signal) => reverseLocation(transport, point, signal)}
        searchErrorMessage={(error) =>
          protectedError(
            error,
            labels?.locationSearchError ?? "Location search is temporarily unavailable",
          )
        }
        automaticAddressByDefault={autoFillGeography}
        lookupDeviceFix={autoFillGeography}
        {...(autoFillGeography && !flowAddressField
          ? {
              onGeographicCandidate: (next: GeographicLocationCandidate | null) => {
                candidate.current = next;
              },
            }
          : {})}
        onConfirm={(point, description, selected) => {
          const pin = {
            latitude: String(Number(point.latitude.toFixed(7))),
            longitude: String(Number(point.longitude.toFixed(7))),
          };
          if (flowAddressField) {
            // A tap/GPS selects the point at once; the resolver subsequently supplies its address.
            // An unnamed point must be described before the wizard can advance.
            const address = description.trim();
            onConfirm({ ...pin, address, pinUnnamed: !address }, selected ?? null);
            return;
          }
          const address = placeSuggestionSchema.shape.address.safeParse(description);
          if (!address.success) {
            setAddressError(
              labels?.invalidAddress ?? "Enter an address between 3 and 300 characters.",
            );
            return;
          }
          onConfirm(
            {
              address: address.data,
              ...pin,
            },
            candidate.current,
          );
        }}
        onCancel={onCancel}
      />
      {addressError ? <p role="alert">{addressError}</p> : null}
    </>
  );
}
