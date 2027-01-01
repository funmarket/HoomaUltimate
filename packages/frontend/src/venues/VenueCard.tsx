import { VENUE_SALE_UNITS, type VenueListing } from "@hooma/contracts/venues";
import { ChevronRight, MapPin, Check } from "lucide-react";
import { Link } from "react-router-dom";
import type { MouseEvent } from "react";
import { listingActivity } from "./venue-catalogue";
import { venueBookingPath, venueDetailPath } from "./venue-paths";
import { venueMoney } from "./venue-presentation";
import { useVenuesText } from "./use-venues-text";

export function VenueCard({
  listing,
  onOpen,
}: {
  readonly listing: VenueListing;
  readonly onOpen: (id: string) => void;
}) {
  const { t, catalogue, language } = useVenuesText();
  const activity = listingActivity(listing, catalogue);
  const option = listing.options.reduce<VenueListing["options"][number] | undefined>(
    (lowest, next) => (!lowest || next.priceMinor < lowest.priceMinor ? next : lowest),
    undefined,
  );
  const link = venueDetailPath(listing.id);
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    onOpen(listing.id);
  }
  const image = listing.place?.imageUrl;
  const city = listing.place?.city ?? listing.standaloneLocation?.city;
  const address = listing.place?.address;
  const location = [listing.place?.name ?? t("independent"), city].filter(Boolean).join(" · ");
  return (
    <article className="venues-card">
      {image ? (
        <div className="venues-card__media">
          <img src={image} loading="lazy" alt="" />
          {activity ? <span className="venues-activity">{activity}</span> : null}
        </div>
      ) : null}
      <div className="venues-card__body">
        {!image && activity ? <small className="venues-activity">{activity}</small> : null}
        <h3 dir="auto">
          <Link className="venues-card__link" to={link} onClick={open}>
            <span>{listing.title}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </h3>
        <address className="venues-address" dir="auto">
          <Link className="venues-card__link" to={link} onClick={open}>
            <MapPin size={17} aria-hidden="true" />
            <span>
              {location}
              {address ? ` · ${address}` : ""}
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </address>
        {listing.description ? <p dir="auto">{listing.description}</p> : null}
        {listing.amenities.length ? (
          <ul className="venues-feature-badges">
            {listing.amenities.slice(0, 3).map((amenity) => (
              <li key={amenity}>
                <Check size={13} aria-hidden="true" />
                {catalogue(amenity)}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="venues-card__bottom">
          {option ? (
            <div>
              <strong>{venueMoney(option.priceMinor, listing.currency, language)}</strong>
              <small className="venues-rate">
                {catalogue(
                  VENUE_SALE_UNITS[option.catalogueUnit as keyof typeof VENUE_SALE_UNITS]?.label ??
                    option.name,
                )}{" "}
                · {t(option.rateBasis)}
              </small>
            </div>
          ) : null}
          <Link
            className="venues-primary"
            to={venueBookingPath(listing.id)}
            aria-label={t(listing.kind === "GYM" ? "joinNamed" : "bookNamed", {
              title: listing.title,
            })}
          >
            {t(listing.kind === "GYM" ? "join" : "book")}
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
