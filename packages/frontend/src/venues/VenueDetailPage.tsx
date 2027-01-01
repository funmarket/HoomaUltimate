import { Map, Navigation, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useId } from "react";
import { Link, useParams } from "react-router-dom";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";
import { PlaceVenueDirections } from "../places/PlaceVenueDirections";
import { useDismissibleLayer } from "../navigation/dismissible-layers";
import { useVenuesApi } from "./api";
import { venueBookingPath, venuesPath } from "./venue-paths";
import { venueError } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueOpenMatches } from "./VenueOpenMatches";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";
import { VenueInformation } from "./VenueInformation";

export function VenueDetailContent({ listingId }: { readonly listingId?: string | undefined }) {
  useVenueSharedText("places");
  const [mapOpen, setMapOpen] = useState(false);
  const api = useVenuesApi();
  const { t } = useVenuesText();
  const read = useCallback(
    (signal: AbortSignal) => api.detail(listingId ?? "", signal),
    [api, listingId],
  );
  const { value: listing, loading, error, retry } = useVenueRead(listingId ? read : null);
  const place = listing?.place;
  const point =
    place && place.latitude !== null && place.longitude !== null
      ? { latitude: place.latitude, longitude: place.longitude }
      : null;
  return (
    <>
      <div className="venues-detail-content">
        <VenueFeedback
          loading={loading}
          error={error ? venueError(error, t, "readError") : undefined}
          retry={retry}
        />
        {listing ? (
          <>
            <VenueInformation listing={listing} offers />
            {point && place ? (
              <div className="venue-detail-map-actions">
                <button
                  className="venue-prototype-outline"
                  type="button"
                  aria-expanded={mapOpen}
                  aria-controls="venue-detail-map"
                  onClick={() => setMapOpen(!mapOpen)}
                >
                  <Map size={18} />
                  {t(mapOpen ? "hideMap" : "showMap")}
                </button>
                <PlaceVenueDirections
                  placeId={place.id}
                  previewShown={mapOpen}
                  summary={
                    <>
                      <Navigation size={18} />
                      {t("directionsQuestion")}
                    </>
                  }
                  summaryClassName="venue-prototype-outline"
                  labels={{
                    loadError: t("directionsLoadError"),
                    denied: t("directionsDenied"),
                    locateError: t("directionsLocateError"),
                    noRoute: t("directionsNoRoute"),
                    unavailable: t("directionsUnavailable"),
                    loading: t("loading"),
                    mapUnavailable: t("directionsMapUnavailable"),
                    openExternal: t("directionsOpenExternal"),
                    calculating: t("directionsCalculating"),
                    calculate: t("directionsCalculate"),
                  }}
                />
              </div>
            ) : place ? (
              <small>{t("noPins")}</small>
            ) : null}
            {point && place && mapOpen ? (
              <div id="venue-detail-map">
                <DeferredOsmRasterMap
                  {...point}
                  label={place.name}
                  markerSrc="/brand/map-pin-places.svg"
                />
              </div>
            ) : null}
            <VenueOpenMatches listing={listing} />
          </>
        ) : null}
      </div>
      {listing ? (
        <footer className="venue-detail-foot">
          <Link to={venueBookingPath(listing.id)} className="venues-primary">
            {t(listing.kind === "GYM" ? "join" : "book")}
          </Link>
        </footer>
      ) : null}
    </>
  );
}
export function VenueDetailPage() {
  const { listingId } = useParams();
  const { t } = useVenuesText();
  return (
    <VenueFrame title={t("placeDetailsQuestion")} backTo={venuesPath}>
      <VenueDetailContent listingId={listingId} />
    </VenueFrame>
  );
}
/** Same real detail read in the original bottom sheet. */
export function VenueDetailSheet({
  listingId,
  onClose,
}: {
  readonly listingId: string;
  readonly onClose: () => void;
}) {
  const { t } = useVenuesText();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useDismissibleLayer(onClose);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="venues-detail-sheet"
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={heading}>{t("placeDetailsQuestion")}</h2>
        <button
          type="button"
          className="venues-sheet-close"
          aria-label={t("closeFlow")}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </header>
      <VenueDetailContent listingId={listingId} />
    </dialog>
  );
}
