import { Link, useSearchParams } from "react-router-dom";
import { AddressField } from "../AddressField";
import { placeLabel, useApprovedPlaces } from "../RideApprovedPlaceSelect";
import { rideContextFromQuery } from "../RideContextSelector";
import { RidePageHead } from "../RidePageHead";
import { emptyDestination, type DestinationFormState } from "../ride-view-model";
import { useRideText } from "../use-ride-text";
import { destinationFromQuery, destinationQuery } from "./destination-query";
import { GoingThere } from "./GoingThere";

/**
 * "Where to?": one box for the destination, then who is going there and a request with it filled in.
 * The address of the page holds the choice, so Back from an offer returns to the same results.
 */
export function RideWherePage() {
  const { t } = useRideText();
  const [query, setQuery] = useSearchParams();
  const { places, loading } = useApprovedPlaces("places");
  const context = rideContextFromQuery();
  const destination = destinationFromQuery(query);
  const place =
    destination?.type === "PLACE" ? places.find(({ id }) => id === destination.placeId) : undefined;
  const point = destination?.customDestinationLocation ?? null;

  const withContext = (params: URLSearchParams) => {
    if (context) params.set("context", context);
    return params;
  };
  const choose = (next: DestinationFormState) =>
    setQuery(withContext(destinationQuery(next)), { replace: true });

  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RidePageHead title={t("whereTo")} backTo="/rides" />
        <AddressField
          label={t("whereGoing")}
          text={place ? placeLabel(place) : (destination?.customDestinationLabel ?? "")}
          location={point}
          places={places}
          keepTypedName={false}
          onTextChange={(text) => choose({ ...emptyDestination, customDestinationLabel: text })}
          onSelectPlace={({ id }) => choose({ ...emptyDestination, type: "PLACE", placeId: id })}
          onLocationConfirm={(at, label) =>
            choose({
              ...emptyDestination,
              customDestinationLabel: label,
              customDestinationLocation: at,
            })
          }
        />
        {destination ? (
          <>
            {point ? (
              <GoingThere context={context} latitude={point.latitude} longitude={point.longitude} />
            ) : place?.latitude != null && place.longitude != null ? (
              <GoingThere context={context} latitude={place.latitude} longitude={place.longitude} />
            ) : destination.type === "PLACE" ? (
              loading ? null : (
                <GoingThere context={context} placeId={destination.placeId} />
              )
            ) : (
              <p className="ride-state">{t("wherePick")}</p>
            )}
            <Link
              className="ride-button ride-button--main"
              to={`/rides/request?${withContext(destinationQuery(destination)).toString()}`}
            >
              {t("requestRide")}
            </Link>
          </>
        ) : null}
      </section>
    </div>
  );
}
