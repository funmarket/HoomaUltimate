import {
  VENUE_ACTIVITY_CATALOG,
  venueActivityFields,
  VENUE_SAFETY_FLAGS,
  contactPhoneSchema,
  type VenueListing,
} from "@hooma/contracts/venues";
import { Phone } from "lucide-react";
import { useVenuesText } from "./use-venues-text";
import { optionTitle } from "./venue-catalogue";
import { venueMoney } from "./venue-presentation";
export function VenueInformation({
  listing,
  offers = false,
}: {
  listing: VenueListing;
  offers?: boolean;
}) {
  const { t, catalogue, language } = useVenuesText();
  const place = listing.place;
  const phone = contactPhoneSchema.safeParse(place?.phone);
  const activity = VENUE_ACTIVITY_CATALOG.find((item) => item.id === listing.activityId);
  const fields = venueActivityFields(listing, activity).filter(
    (field) => listing.attributes[field.id] !== undefined,
  );
  const programs = listing.attributes["gym-programs"];
  const programNames = Array.isArray(programs)
    ? programs.map((id) =>
        catalogue(VENUE_ACTIVITY_CATALOG.find((item) => item.id === id)?.label ?? id),
      )
    : [];
  const country = place?.countryCode ?? listing.standaloneLocation?.countryCode;
  const countryName = country
    ? new Intl.DisplayNames([language], { type: "region" }).of(country)
    : "";
  return (
    <section className="venue-information">
      <strong dir="auto">{listing.title}</strong>
      <small dir="auto">{place?.name ?? t("independent")}</small>
      <address dir="auto">
        {[place?.address, place?.city ?? listing.standaloneLocation?.city, countryName]
          .filter(Boolean)
          .join(" · ")}
      </address>
      {listing.delivery ? (
        <small>
          {t(
            listing.delivery === "ONLINE"
              ? "deliveryOnline"
              : listing.delivery === "CLIENT_LOCATION"
                ? "deliveryClient"
                : "deliveryArranged",
          )}
        </small>
      ) : null}
      {listing.description ? <small dir="auto">{listing.description}</small> : null}
      {place?.images.length ? (
        <div className="venue-information__photos">
          {place.images.map((image) => (
            <img key={image.id} src={image.imageUrl} loading="lazy" alt={place.name} />
          ))}
        </div>
      ) : place?.imageUrl ? (
        <div className="venue-information__photos">
          <img src={place.imageUrl} alt={place.name} />
        </div>
      ) : null}
      {fields.length ? (
        <dl className="venue-information__facts">
          {fields.map((field) => {
            const value = listing.attributes[field.id];
            return (
              <div key={field.id}>
                <dt>{catalogue(field.label)}</dt>
                <dd dir="auto">
                  {Array.isArray(value)
                    ? value.map(catalogue).join(" · ")
                    : typeof value === "boolean"
                      ? t(value ? "yes" : "no")
                      : typeof value === "number"
                        ? new Intl.NumberFormat(language).format(value)
                        : field.type === "select" && value
                          ? catalogue(value)
                          : value}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      {phone.success ? (
        <a className="venue-prototype-outline" href={"tel:" + phone.data}>
          <Phone size={18} />
          {t("callVenue")}
        </a>
      ) : null}
      {typeof listing.attributes["custom-description"] === "string" ? (
        <small dir="auto">{listing.attributes["custom-description"]}</small>
      ) : null}
      {programNames.length || typeof listing.attributes["custom-gym-program"] === "string" ? (
        <small>
          {t("programs")} ·{" "}
          {[...programNames, String(listing.attributes["custom-gym-program"] ?? "")]
            .filter(Boolean)
            .join(" · ")}
        </small>
      ) : null}
      {typeof listing.attributes["custom-gym-program-description"] === "string" ? (
        <small dir="auto">{listing.attributes["custom-gym-program-description"]}</small>
      ) : null}
      {listing.amenities.length ? (
        <small>{listing.amenities.map(catalogue).join(" · ")}</small>
      ) : null}
      {listing.attributes["weather-dependent"] === true ? (
        <small>{t("weatherDependent")}</small>
      ) : null}
      {listing.safety?.flags.map((flag) => (
        <small key={flag}>{catalogue(VENUE_SAFETY_FLAGS[flag])}</small>
      ))}
      {listing.safety?.minimumAge ? (
        <small>
          {catalogue("Minimum age")} · {listing.safety.minimumAge}
        </small>
      ) : null}
      {listing.safety?.instructions ? (
        <small dir="auto">{listing.safety.instructions}</small>
      ) : null}
      {listing.instructions ? <small dir="auto">{listing.instructions}</small> : null}
      {offers ? (
        <dl className="venue-information__facts">
          {listing.options.map((option) => (
            <div key={option.id}>
              <dt>{optionTitle(option, t)}</dt>
              <dd>
                {venueMoney(option.priceMinor, listing.currency, language)} · {t(option.rateBasis)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
