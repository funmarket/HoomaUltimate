import {
  VENUE_ACTIVITY_CATALOG,
  venueActivityFields,
  VENUE_SAFETY_FLAGS,
  contactPhoneSchema,
} from "@hooma/contracts/venues";
import { MapPin, Phone, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DeferredOsmRasterMap } from "../maps/DeferredOsmRasterMap";
import { PlaceVenueDirections } from "../places/PlaceVenueDirections";
import { useVenuesApi } from "./api";
import { listingActivity, optionTitle } from "./venue-catalogue";
import { venueBookingPath, venuesPath } from "./venue-paths";
import { venueError, venueMoney } from "./venue-presentation";
import { useVenueRead } from "./use-venue-read";
import { useVenuesText } from "./use-venues-text";
import { VenueOpenMatches } from "./VenueOpenMatches";
import { VenueFeedback, VenueFrame, useVenueSharedText } from "./VenueFrame";

export function VenueDetailContent({ listingId }: { readonly listingId?: string | undefined }) {
  useVenueSharedText("places");
  const [mapOpen, setMapOpen] = useState(false);
  const api = useVenuesApi();
  const { t, catalogue, language } = useVenuesText();
  const read = useCallback(
    (signal: AbortSignal) => api.detail(listingId ?? "", signal),
    [api, listingId],
  );
  const { value: listing, loading, error, retry } = useVenueRead(listingId ? read : null);
  const place = listing?.place;
  const publicPhone = contactPhoneSchema.safeParse(place?.phone);
  const activity = VENUE_ACTIVITY_CATALOG.find(({ id }) => id === listing?.activityId);
  const fields = listing
    ? venueActivityFields(listing, activity).filter(
        ({ id }) => listing.attributes[id] !== undefined,
      )
    : [];
  const savedPrograms = listing?.attributes["gym-programs"];
  const programs = Array.isArray(savedPrograms)
    ? VENUE_ACTIVITY_CATALOG.filter(({ id }) => savedPrograms.includes(id))
    : [];
  const customProgram = listing?.attributes["custom-gym-program"];
  const point =
    place && place.latitude !== null && place.longitude !== null
      ? { latitude: place.latitude, longitude: place.longitude }
      : null;
  return (
    <div className="venues-detail-content">
      <VenueFeedback
        loading={loading}
        error={error ? venueError(error, t, "readError") : undefined}
        retry={retry}
      />
      {listing ? (
        <>
          {place?.images.length ? (
            <div className="venues-photos">
              {place.images.map((image) => (
                <img key={image.imageUrl} src={image.imageUrl} loading="lazy" alt={place.name} />
              ))}
            </div>
          ) : place?.imageUrl ? (
            <img className="venues-cover" src={place.imageUrl} alt={place.name} />
          ) : null}
          <section className="venues-detail-section" aria-label={t("details")}>
            <strong>{listingActivity(listing, catalogue)}</strong>
            {listing.description ? <p dir="auto">{listing.description}</p> : null}
            {place ? (
              <>
                <strong dir="auto">{place.name}</strong>
                <address className="venues-address" dir="auto">
                  <MapPin aria-hidden="true" size={16} /> {place.address}
                </address>
                {publicPhone.success ? (
                  <a className="hooma-touch-action" href={`tel:${publicPhone.data}`}>
                    <Phone size={17} aria-hidden="true" /> {t("callVenue")}
                  </a>
                ) : null}
              </>
            ) : (
              <p dir="auto">
                {[t("independent"), listing.standaloneLocation?.city].filter(Boolean).join(" · ")}
              </p>
            )}
            {listing.delivery ? (
              <p>
                {t(
                  {
                    ONLINE: "deliveryOnline",
                    CLIENT_LOCATION: "deliveryClient",
                    ARRANGED: "deliveryArranged",
                  }[listing.delivery] as "deliveryOnline" | "deliveryClient" | "deliveryArranged",
                )}
              </p>
            ) : null}
            {listing.instructions ? <p dir="auto">{listing.instructions}</p> : null}
            {point && place ? (
              <div className="venues-row">
                <button
                  className="hooma-touch-action"
                  type="button"
                  aria-expanded={mapOpen}
                  aria-controls="venue-detail-map"
                  onClick={() => setMapOpen(!mapOpen)}
                >
                  {t(mapOpen ? "hideMap" : "showMap")}
                </button>
                <PlaceVenueDirections placeId={place.id} />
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
          </section>
          {fields.length ? (
            <section className="venues-detail-section">
              <h2>{t("facilityTitle")}</h2>
              <dl className="venues-quote">
                {fields.map((field) => {
                  const value = listing.attributes[field.id];
                  const display = Array.isArray(value)
                    ? value.map(catalogue).join(", ")
                    : typeof value === "boolean"
                      ? t(value ? "yes" : "no")
                      : typeof value === "number"
                        ? new Intl.NumberFormat(language).format(value)
                        : field.type === "select" && value
                          ? catalogue(value)
                          : value;
                  return (
                    <div key={field.id}>
                      <dt>{catalogue(field.label)}</dt>
                      <dd dir="auto">{display}</dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ) : null}
          {programs.length || typeof customProgram === "string" ? (
            <section className="venues-detail-section">
              <h2>{t("programs")}</h2>
              <ul>
                {programs.map(({ id, label }) => (
                  <li key={id}>{catalogue(label)}</li>
                ))}
                {typeof customProgram === "string" ? <li dir="auto">{customProgram}</li> : null}
              </ul>
            </section>
          ) : null}
          {listing.safety &&
          (listing.safety.flags.length ||
            listing.safety.minimumAge ||
            listing.safety.instructions) ? (
            <section className="venues-detail-section">
              <h2>{t("sectionSafety")}</h2>
              <ul>
                {listing.safety.flags.map((flag) => (
                  <li key={flag}>{catalogue(VENUE_SAFETY_FLAGS[flag])}</li>
                ))}
              </ul>
              {listing.safety.minimumAge ? (
                <p>
                  {catalogue("Minimum age")}: {listing.safety.minimumAge}
                </p>
              ) : null}
              {listing.safety.instructions ? <p dir="auto">{listing.safety.instructions}</p> : null}
            </section>
          ) : null}
          {listing.amenities.length ? (
            <section className="venues-detail-section">
              <h2>{t("amenities")}</h2>
              <ul>
                {listing.amenities.map((item) => (
                  <li key={item}>{catalogue(item)}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="venues-detail-section">
            <h2>{t("offers")}</h2>
            <dl className="venues-quote">
              {listing.options.map((option) => (
                <div key={option.id}>
                  <dt dir="auto">{optionTitle(option, t)}</dt>
                  <dd>
                    {venueMoney(option.priceMinor, listing.currency, language)} ·{" "}
                    {t(option.rateBasis)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <VenueOpenMatches listing={listing} />
          <Link to={venueBookingPath(listing.id)} className="venues-primary">
            {t(listing.kind === "GYM" ? "join" : "book")}
          </Link>
        </>
      ) : null}
    </div>
  );
}

export function VenueDetailPage() {
  const { listingId } = useParams();
  const { t } = useVenuesText();
  return (
    <VenueFrame title={t("details")} backTo={venuesPath}>
      <VenueDetailContent listingId={listingId} />
    </VenueFrame>
  );
}

/** A real browser dialog over the current directory; no duplicate directory data or mock content. */
export function VenueDetailSheet({
  listingId,
  onClose,
}: {
  readonly listingId: string;
  readonly onClose: () => void;
}) {
  const { t } = useVenuesText();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => {
      if (element.open) element.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="venues-detail-sheet"
      aria-labelledby="venue-detail-sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id="venue-detail-sheet-title">{t("details")}</h2>
        <button
          type="button"
          className="venues-sheet-close"
          aria-label={t("closeFlow")}
          onClick={onClose}
        >
          <X size={21} aria-hidden="true" />
        </button>
      </header>
      <VenueDetailContent listingId={listingId} />
    </dialog>
  );
}
