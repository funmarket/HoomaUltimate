import { Suspense, useMemo, useState } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import type { RidePrivateLocation } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";

const OsmLocationPicker = lazyWithReload(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

export function RidePrivateLocationSelector({
  title,
  localOnly = false,
  value,
  onChange,
}: {
  readonly title: string;
  readonly localOnly?: boolean;
  readonly value: RidePrivateLocation | null;
  readonly onChange: (value: RidePrivateLocation | null) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [open, setOpen] = useState(false);
  return (
    <section className="ride-private-location">
      <p>{value ? `${title}: ${value.label}` : `${title}: not selected`}</p>
      <div className="ride-actions">
        <button
          type="button"
          className="ride-button"
          onClick={() => setOpen((current) => !current)}
        >
          {value ? `Change ${title.toLowerCase()}` : `Choose ${title.toLowerCase()}`}
        </button>
        {value ? (
          <button type="button" className="ride-button" onClick={() => onChange(null)}>
            Clear private location
          </button>
        ) : null}
      </div>
      {open ? (
        <Suspense fallback={<p>Loading location map…</p>}>
          <OsmLocationPicker
            initial={value ? { latitude: value.latitude, longitude: value.longitude } : null}
            initialLabel={value?.label ?? null}
            localOnly={localOnly}
            {...(localOnly ? {} : { searchLocations: api.searchLocations })}
            searchErrorMessage={(reason) =>
              protectedError(
                reason,
                "Address search is unavailable. Choose a map point or use GPS.",
              )
            }
            onCancel={() => setOpen(false)}
            onConfirm={(point, label) => {
              onChange({ ...point, label });
              setOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}
