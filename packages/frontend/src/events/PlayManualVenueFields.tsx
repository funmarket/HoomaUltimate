import { useHoomaTranslation } from "@hooma/ui";
import "./play-venue-map.css";
import { lazyWithReload } from "@hooma/ui/lazy";
import { Suspense } from "react";
import { useHoomaFrontend } from "../context";
import { reverseLocation, searchLocations } from "../maps/location-api";
import { type ManualVenue, venueAfterAddressEdit, venueAfterPinConfirm } from "./play-manual-venue";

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
}: {
  readonly value: ManualVenue;
  readonly onChange: (next: ManualVenue) => void;
}) {
  const { t } = useHoomaTranslation("play");
  const { transport, protectedError } = useHoomaFrontend();
  const details = (
    <>
      {value.pin ? (
        <>
          <input type="hidden" name="venueLatitude" value={value.pin.latitude} />
          <input type="hidden" name="venueLongitude" value={value.pin.longitude} />
          <button
            type="button"
            className="play-venue__remove"
            onClick={() => onChange({ ...value, pin: null, pinUnnamed: false })}
          >
            {t("playVenueRemovePin")}
          </button>
        </>
      ) : null}
      <label>
        <span className="play-hidden">{t("locationName")}</span>
        <input
          className="hooma-touch-input"
          name="venueName"
          maxLength={120}
          autoComplete="organization"
          value={value.name}
          placeholder={`${t("locationName")} (${t("optional")})`}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
        />
      </label>
    </>
  );
  return (
    <div className="play-venue__manual">
      <Suspense
        fallback={
          <label>
            <span>{t("address")}</span>
            <input
              className="hooma-touch-input"
              name="address"
              required
              maxLength={240}
              value={value.address}
              onChange={(event) => onChange(venueAfterAddressEdit(value, event.target.value))}
            />
            <small className="muted">{t("playVenueMapLoading")}</small>
          </label>
        }
      >
        <OsmLocationPicker
          initial={value.pin}
          addressField={{
            name: "address",
            label: t("address"),
            placeholder: t("addressHint"),
            value: value.address,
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
          onConfirm={(point, label) => onChange(venueAfterPinConfirm(value, point, label))}
          onCancel={() => onChange({ ...value, pin: null })}
        />
      </Suspense>
    </div>
  );
}
