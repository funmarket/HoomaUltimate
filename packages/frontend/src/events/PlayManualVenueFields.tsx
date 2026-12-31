import "./play-form.css";
import { useHoomaTranslation } from "@hooma/ui";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense } from "react";
import { useHoomaFrontend } from "../context";
import english from "@hooma/ui/profile-english";
import { VenueCountryField } from "../maps/VenueCountryField";
import { reverseLocation, searchLocations } from "../maps/location-api";
import { type ManualVenue, venueAfterAddressEdit, venueAfterPinConfirm } from "./play-manual-venue";
import "./play-venue.css";

const OsmLocationPicker = lazyWithReload(() =>
  import("../maps/OsmLocationPicker").then((component) => ({
    default: component.OsmLocationPicker,
  })),
);

/**
 * The name, address and map pin of an Other location Play game. Used by create and by the
 * organizer's edit page, so both save the same three fields.
 */
export function PlayManualVenueFields({
  value,
  onChange,
  optional = false,
}: {
  readonly value: ManualVenue;
  readonly onChange: (next: ManualVenue) => void;
  /** The address may be left empty. */
  readonly optional?: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const { t: profileText } = useHoomaTranslation("profile");
  const { transport, protectedError } = useHoomaFrontend();
  const details = (
    <>
      <label className="play-field">
        <span>{profileText("homeLocationCity", { defaultValue: english.homeLocationCity })}</span>
        <input
          className="play-input"
          name="venueCity"
          value={value.city ?? ""}
          maxLength={100}
          autoComplete="address-level2"
          dir="auto"
          onChange={(event) => onChange({ ...value, city: event.target.value })}
        />
      </label>
      <VenueCountryField
        value={value.countryCode ?? ""}
        className="play-field"
        onChange={(countryCode) => onChange({ ...value, countryCode })}
      />
      {value.pin ? (
        <>
          <input type="hidden" name="venueLatitude" value={value.pin.latitude} />
          <input type="hidden" name="venueLongitude" value={value.pin.longitude} />
          <button
            type="button"
            className="osm-address__locate"
            onClick={() => onChange({ ...value, pin: null, pinUnnamed: false })}
          >
            {t("playVenueRemovePin")}
          </button>
        </>
      ) : null}
      <input
        className="play-input"
        name="venueName"
        maxLength={120}
        autoComplete="organization"
        aria-label={t("locationName")}
        value={value.name}
        placeholder={`${t("locationName")} (${t("optional")})`}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
      />
    </>
  );
  return (
    <Suspense
      fallback={
        <>
          <label className="play-field">
            <span>{t("address")}</span>
            <input
              className="play-input"
              name="address"
              required={!optional}
              maxLength={240}
              value={value.address}
              onChange={(event) => onChange(venueAfterAddressEdit(value, event.target.value))}
            />
            <small>{t("playVenueMapLoading")}</small>
          </label>
          {details}
        </>
      }
    >
      <OsmLocationPicker
        initial={value.pin}
        addressField={{
          name: "address",
          label: t("address"),
          placeholder: t("addressHint"),
          value: value.address,
          required: !optional,
          onType: (address) => onChange(venueAfterAddressEdit(value, address)),
          text: {
            searching: t("playVenueSearching"),
            locating: t("playVenueLocating"),
            lookingUp: t("playVenueLookingUp"),
            noResults: t("playVenueNoResults"),
            locationFailed: t("playVenueLocationFailed"),
            useCurrentLocation: t("playVenueUseLocation"),
          },
          children: details,
        }}
        searchLocations={(query, signal) => searchLocations(transport, query, signal)}
        lookupAddress={(point, signal) => reverseLocation(transport, point, signal)}
        searchErrorMessage={(reason) => protectedError(reason, t("playVenueSearchUnavailable"))}
        onConfirm={(point, label, candidate) =>
          onChange(venueAfterPinConfirm(value, point, label, candidate))
        }
        onCancel={() => onChange({ ...value, pin: null })}
      />
    </Suspense>
  );
}
