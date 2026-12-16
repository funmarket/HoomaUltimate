import { usePitchText } from "./use-pitch-text";
import { useMemo, useState } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { PhoneIcon, PinIcon } from "../ui/HoomaIcons";
import { formatPitchHourlyRate } from "./pricing";

function locationLabel(item: PublicPitch): string {
  const { place } = item;
  return [place.city, place.houma].filter(Boolean).join(" - ") || place.address;
}

function MoneyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="6" width="18" height="12" rx="1.5" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M6.5 9v6M17.5 9v6" />
    </svg>
  );
}

function imageCandidates(item: PublicPitch): string[] {
  const candidates = item.place.images.map((image) => image.imageUrl);
  if (item.place.imageUrl && !candidates.includes(item.place.imageUrl)) {
    candidates.push(item.place.imageUrl);
  }
  return candidates;
}

export function PitchTicket({ item }: { readonly item: PublicPitch }) {
  const { t } = usePitchText();
  const images = useMemo(() => imageCandidates(item), [item]);
  const [imageIndex, setImageIndex] = useState(0);
  const cover = images[imageIndex] ?? null;
  // The only public price is derived from field pricing: that is what quotes and bookings charge.
  const resourceStartingRate = item.resourcePricing?.startingRate ?? null;
  const rate = resourceStartingRate
    ? formatPitchHourlyRate(resourceStartingRate.amountMinor, resourceStartingRate.currency)
    : item.resourcePricing?.rates.length
      ? t("fieldSpecificRates")
      : t("ratesPending");
  const rateCurrency = resourceStartingRate?.currency ?? "";
  const contact = item.place.phone || item.place.email || t("contactVenue");
  const ownershipLabel =
    item.directorySource !== "OWNER"
      ? null
      : item.hasActiveVerifiedOwnership
        ? t("verifiedOwner")
        : t("unverifiedOwner");

  function showNextImage() {
    setImageIndex((current) => (current + 1 < images.length ? current + 1 : images.length));
  }

  return (
    <article className="pitch-ticket">
      <a
        className="pitch-ticket__link"
        href={`/pitch/${item.place.id}`}
        aria-label={t("viewVenue", { name: item.place.name })}
      >
        <div className="pitch-ticket__paper">
          <div className="pitch-ticket__information">
            <div className="pitch-ticket__main">
              <div className="pitch-ticket__identity">
                <p className="pitch-ticket__eyebrow">{t("rental")}</p>
                <div className="pitch-ticket__name-wrap">
                  <h2 className="pitch-ticket__name" dir="auto">
                    {item.place.name}
                  </h2>
                </div>
                <p className="pitch-ticket__location" dir="auto">
                  {locationLabel(item)}
                </p>
                {ownershipLabel ? (
                  <p
                    className={`pitch-ticket__ownership${item.hasActiveVerifiedOwnership ? "" : " pitch-ticket__ownership--pending"}`}
                    aria-label={t("ownership")}
                  >
                    {item.hasActiveVerifiedOwnership ? (
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="m5 12.5 4.2 4.2L19 7" />
                      </svg>
                    ) : null}
                    {ownershipLabel}
                  </p>
                ) : null}
              </div>

              <div className="pitch-ticket__rate">
                <span className="pitch-ticket__rate-label">{t("startingRate")}</span>
                <div
                  className={`pitch-ticket__rate-value${resourceStartingRate ? "" : " pitch-ticket__rate-value--pending"}`}
                >
                  <strong>{rate}</strong>
                  {rateCurrency ? <span>{rateCurrency}</span> : null}
                </div>
                <span className="pitch-ticket__rate-period">
                  {resourceStartingRate ? t("perHour") : ""}
                </span>
                <span className="pitch-ticket__book">{t("bookPitch")}</span>
              </div>
            </div>

            <dl className="pitch-ticket__facts">
              <div>
                <dt>
                  <PinIcon size={20} />
                  {t("address")}
                </dt>
                <dd dir="auto">{item.place.address}</dd>
              </div>
              <div>
                <dt>
                  <MoneyIcon />
                  {t("houma")}
                </dt>
                <dd dir="auto">{item.place.houma || item.place.city || item.place.name}</dd>
              </div>
              <div>
                <dt>
                  <PhoneIcon size={20} />
                  {t("contact")}
                </dt>
                <dd dir="auto">{contact}</dd>
              </div>
            </dl>
          </div>

          <aside className="pitch-ticket__stub" aria-label="HOOMA Pitch">
            <img src="/brand/hooma-pitch-stub.svg" alt="HOOMA Pitch" />
          </aside>
        </div>

        <div className="pitch-ticket__resource-strip" aria-hidden="true">
          <img src="/brand/hooma-play-more.png" alt="" />
        </div>

        <div className="pitch-ticket__photo">
          {cover ? (
            <img
              src={cover}
              alt={t("venuePhoto", { name: item.place.name })}
              referrerPolicy="no-referrer"
              onError={showNextImage}
            />
          ) : (
            <div className="pitch-ticket__photo-empty">
              <img src="/brand/hooma-wordmark.webp" alt="" />
              <span>{t("noPhoto")}</span>
            </div>
          )}
        </div>
      </a>
    </article>
  );
}
