import type { VenueListing } from "@hooma/contracts/venues";
import { useMemo, useState } from "react";
import { MatchPinsMap, type MapPin } from "../maps/MatchPinsMap";
import { useNearbyDevicePosition } from "../maps/device/useNearbyDevicePosition";
import { useVenuesText } from "./use-venues-text";
import { VenueCard } from "./VenueCard";

export function VenueDiscoveryMap({
  listings,
  onOpen,
}: {
  readonly listings: readonly VenueListing[];
  readonly onOpen: (id: string) => void;
}) {
  const [selected, setSelected] = useState("");
  const [failed, setFailed] = useState(false);
  const { t } = useVenuesText();
  const device = useNearbyDevicePosition("");
  const pins = useMemo(
    () =>
      listings.flatMap<MapPin>(({ id, title, place }) => {
        if (!place || place.latitude === null || place.longitude === null) return [];
        return [
          {
            key: id,
            latitude: place.latitude,
            longitude: place.longitude,
            approximate: false,
            count: 1,
            label: title,
          },
        ];
      }),
    [listings],
  );
  const preview = listings.find(({ id }) => id === selected);
  return (
    <section className="venues-map" aria-label={t("map")}>
      {!failed && pins.length ? (
        <div className="venues-map__canvas">
          <MatchPinsMap
            pins={pins}
            selected={selected}
            label={t("map")}
            onSelect={setSelected}
            onFail={() => setFailed(true)}
            you={device.point}
            youLabel={t("yourLocation")}
            locateLabel={t("yourLocation")}
            recentre={0}
            onLocate={() => void device.locate()}
          />
        </div>
      ) : (
        <p role="status">{t(failed ? "mapFailed" : "noPins")}</p>
      )}
      {device.pending ? <p role="status">{t("locating")}</p> : null}
      {device.error ? <p role="alert">{t("locationFailed")}</p> : null}
      {preview ? <VenueCard listing={preview} onOpen={onOpen} /> : null}
      <div className="venues-row">
        {pins.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className="hooma-touch-action"
            aria-pressed={selected === key}
            onClick={() => setSelected(key)}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
