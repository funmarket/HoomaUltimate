import { useMemo, useState } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { FitSingleLineText } from "../ui/FitSingleLineText";
import { formatPitchHourlyRate } from "./pricing";

function locationLabel(item: PublicPitch): string {
  const { place } = item;
  return [place.city, place.houma].filter(Boolean).join(" · ") || place.address;
}

function imageCandidates(item: PublicPitch): string[] {
  const candidates = item.place.images.map((image) => image.imageUrl);
  if (item.place.imageUrl && !candidates.includes(item.place.imageUrl)) {
    candidates.push(item.place.imageUrl);
  }
  return candidates;
}

export function PitchTicket({ item }: { readonly item: PublicPitch }) {
  const images = useMemo(() => imageCandidates(item), [item]);
  const [imageIndex, setImageIndex] = useState(0);
  const cover = images[imageIndex] ?? null;
  const hasResources = (item.resourcePricing?.activeResourceCount ?? 0) > 0;
  const resourceStartingRate = item.resourcePricing?.startingRate;
  const rate = hasResources
    ? resourceStartingRate
      ? formatPitchHourlyRate(resourceStartingRate.amountMinor, resourceStartingRate.currency)
      : item.resourcePricing?.rates.length
        ? "Field-specific rates"
        : "Rates being set"
    : formatPitchHourlyRate(item.hourlyRateMinor, item.currency);
  const rateCurrency = hasResources ? (resourceStartingRate?.currency ?? "") : item.currency;
  const contact = item.place.phone || item.place.email || "Contact venue";
  const ownershipLabel =
    item.directorySource !== "OWNER"
      ? null
      : item.hasActiveVerifiedOwnership
        ? "Verified owner"
        : "Owner submission · not verified";

  function showNextImage() {
    setImageIndex((current) => (current + 1 < images.length ? current + 1 : images.length));
  }

  return (
    <article className="pitch-ticket">
      <a
        className="pitch-ticket__link"
        href={`/pitch/${item.place.id}`}
        aria-label={`View ${item.place.name}`}
      >
        <div className="pitch-ticket__paper">
          <div className="pitch-ticket__information">
            <div className="pitch-ticket__main">
              <div className="pitch-ticket__identity">
                <p className="pitch-ticket__eyebrow">PITCH RENTAL</p>
                <div className="pitch-ticket__name-wrap">
                  <FitSingleLineText
                    text={item.place.name}
                    className="pitch-ticket__name"
                    minFontSize={25}
                    maxFontSize={46}
                  />
                </div>
                <p className="pitch-ticket__location">{locationLabel(item)}</p>
                {ownershipLabel ? (
                  <p className="pitch-ticket__ownership" aria-label="Ownership status">
                    {ownershipLabel}
                  </p>
                ) : null}
              </div>

              <div className="pitch-ticket__rate">
                <span className="pitch-ticket__rate-label">
                  {hasResources ? "FROM RATE" : "HOURLY RATE"}
                </span>
                <div className="pitch-ticket__rate-value">
                  <strong>{rate}</strong>
                  {rateCurrency ? <span>{rateCurrency}</span> : null}
                </div>
                <span className="pitch-ticket__rate-period">
                  {hasResources && !resourceStartingRate ? "" : "/ hour"}
                </span>
                <span className="pitch-ticket__offer">FULL PITCH RENTAL</span>
              </div>
            </div>

            <dl className="pitch-ticket__facts">
              <div>
                <dt>Address</dt>
                <dd>{item.place.address}</dd>
              </div>
              <div>
                <dt>Houma</dt>
                <dd>{item.place.houma || item.place.city || item.place.name}</dd>
              </div>
              <div>
                <dt>Contact</dt>
                <dd>{contact}</dd>
              </div>
            </dl>
          </div>

          <aside className="pitch-ticket__stub" aria-label="HOOMA Pitch">
            <img src="/brand/hooma-pitch-stub.svg" alt="HOOMA" />
          </aside>
        </div>

        <div className="pitch-ticket__resource-strip" aria-hidden="true" />

        <div className="pitch-ticket__photo">
          {cover ? (
            <img
              src={cover}
              alt={`${item.place.name} pitch`}
              referrerPolicy="no-referrer"
              onError={showNextImage}
            />
          ) : (
            <div className="pitch-ticket__photo-empty">
              <img src="/brand/hooma-wordmark.webp" alt="" />
              <span>Pitch photo unavailable</span>
            </div>
          )}
        </div>
      </a>
    </article>
  );
}
