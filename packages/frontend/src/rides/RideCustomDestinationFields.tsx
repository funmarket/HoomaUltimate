import { lazy, Suspense, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import type { DestinationFormState } from "./ride-view-model";

const OsmLocationPicker = lazy(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

export function RideCustomDestinationFields({
  value,
  onChange,
  disabled = false,
}: {
  readonly value: DestinationFormState;
  readonly onChange: (value: DestinationFormState) => void;
  readonly disabled?: boolean;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [pickerOpen, setPickerOpen] = useState(false);
  return (
    <div className="ride-form__destination">
      <label className="ride-field">
        <span>Destination address or place</span>
        <input
          value={value.customDestinationLabel}
          disabled={disabled}
          maxLength={160}
          required
          onChange={(event) => {
            setPickerOpen(false);
            onChange({
              ...value,
              customDestinationLabel: event.target.value,
              customDestinationLocation: null,
            });
          }}
        />
      </label>
      <p>
        {value.customDestinationLocation
          ? "Map location confirmed."
          : "Map location is optional. You can confirm a point by map or GPS without searching."}
      </p>
      <button
        type="button"
        className="ride-button"
        disabled={disabled}
        onClick={() => setPickerOpen(true)}
      >
        Choose on map
      </button>
      {pickerOpen && !disabled ? (
        <Suspense fallback={<p>Loading map…</p>}>
          <OsmLocationPicker
            initial={value.customDestinationLocation ?? null}
            initialLabel={value.customDestinationLabel}
            prefillSearch
            preserveLabelOnMove
            labelMaxLength={160}
            searchLocations={api.searchLocations}
            searchErrorMessage={(reason) =>
              protectedError(
                reason,
                "Address search is unavailable. Choose a map point or use GPS.",
              )
            }
            onCancel={() => setPickerOpen(false)}
            onConfirm={(point, label) => {
              onChange({
                ...value,
                customDestinationLabel: label,
                customDestinationLocation: point,
              });
              setPickerOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
