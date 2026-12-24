import { useAthletesText } from "./use-athletes-text";
import { Suspense, useCallback, useState } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import type { LabeledGeographicPoint } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { searchLocations } from "../maps/location-api";
import { VenueDirections } from "../maps/VenueDirections";

const OsmLocationPicker = lazyWithReload(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

export function MeetingPointEditor({
  point,
  disabled,
  onChange,
}: {
  readonly point: LabeledGeographicPoint | null;
  readonly disabled: boolean;
  readonly onChange: (point: LabeledGeographicPoint | null) => void;
}) {
  const { t } = useAthletesText();
  const { transport, protectedError } = useHoomaFrontend();
  const [open, setOpen] = useState(false);
  return (
    <div>
      {point ? (
        <p>
          {t("meetingPoint")} {point.label}
        </p>
      ) : null}
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? t("closeMeetingPicker") : point ? t("changeMeetingPoint") : t("addMeetingPoint")}
      </button>
      {point ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={disabled}
          onClick={() => {
            setOpen(false);
            onChange(null);
          }}
        >
          {t("removeMeetingPoint")}
        </button>
      ) : null}
      {open && !disabled ? (
        <Suspense fallback={<p role="status">{t("loadingPicker")}</p>}>
          <OsmLocationPicker
            initial={point}
            initialLabel={point?.label ?? null}
            presentation="gps-first"
            searchLocations={(query, signal) => searchLocations(transport, query, signal)}
            searchErrorMessage={(reason) =>
              protectedError(reason, "Unable to search for a location")
            }
            onConfirm={(coordinates, label) => {
              onChange({ ...coordinates, label });
              setOpen(false);
            }}
            onCancel={() => setOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

export function MeetingPointDirections({
  communityId,
  entryId,
  onAccessLost,
}: {
  readonly communityId: string;
  readonly entryId: string;
  readonly onAccessLost: () => void;
}) {
  const { api } = useHoomaFrontend();
  const load = useCallback(
    (signal: AbortSignal) => api.athletes.calendarDirectionsVenue(communityId, entryId, signal),
    [api, communityId, entryId],
  );
  const routeFrom = useCallback(
    (origin: GeographicCoordinates, signal: AbortSignal) =>
      api.athletes.calendarDrivingDirections(communityId, entryId, origin, signal),
    [api, communityId, entryId],
  );
  return (
    <VenueDirections
      summary="Meeting point map and directions"
      load={load}
      routeFrom={routeFrom}
      tileFree
      revalidateWhileOpen
      onAccessLost={onAccessLost}
    />
  );
}
