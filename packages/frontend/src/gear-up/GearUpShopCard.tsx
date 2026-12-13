import { GEAR_UP_PRODUCT_CATEGORY_LABELS, type PublicGearUpShop } from "@hooma/contracts/gear-up";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { PinIcon } from "../ui/HoomaIcons";
import { GEAR_UP_SPORT_LABELS, distanceLabel } from "./presentation";

function locationLabel(shop: PublicGearUpShop): string {
  return [shop.place.houma, shop.place.city].filter(Boolean).join(" · ") || shop.place.address;
}

function sourceLabel(shop: PublicGearUpShop): string {
  return shop.place.submissionOrigin === "OWNER"
    ? "By Owner"
    : "FanHub — Added by the HOOMA community";
}

function offerLabel(shop: PublicGearUpShop): string {
  const hasSportswear = shop.offerTypes.includes("SPORTSWEAR");
  const hasGear = shop.offerTypes.includes("GEAR");
  if (hasSportswear && hasGear) return "SPORTSWEAR · GEAR";
  if (hasGear) return "GEAR";
  return "SPORTSWEAR";
}

export function GearUpShopCard({
  shop,
  from,
}: {
  readonly shop: PublicGearUpShop;
  /** Device position for the display-only distance label. */
  readonly from?: GeographicCoordinates | null;
}) {
  const distance = distanceLabel(from, shop.place);
  const tags = [
    ...shop.sports.map((sport) => GEAR_UP_SPORT_LABELS[sport]),
    ...shop.categories.map((category) => GEAR_UP_PRODUCT_CATEGORY_LABELS[category]),
  ].slice(0, 4);

  return (
    <article className="gear-up-shop-card">
      <div className="gear-up-shop-card__media">
        {shop.place.imageUrl ? (
          <img src={shop.place.imageUrl} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="gear-up-shop-card__placeholder">HOOMA</span>
        )}
        {shop.verifiedOwner ? (
          <span className="gear-up-shop-card__verified">Verified Owner</span>
        ) : null}
      </div>

      <div className="gear-up-shop-card__body">
        <div className="gear-up-shop-card__heading">
          <div>
            <p className="gear-up-shop-card__eyebrow">{offerLabel(shop)}</p>
            <h2>{shop.place.name}</h2>
          </div>
          <p className="gear-up-shop-card__location">
            <PinIcon size={18} />
            <span>{locationLabel(shop)}</span>
            {distance ? <strong className="gear-up-distance">{distance}</strong> : null}
          </p>
        </div>

        {tags.length ? (
          <div className="gear-up-shop-card__tags" aria-label="Sports and categories">
            {tags.map((tag, index) => (
              <span key={`${tag}:${index}`}>{tag}</span>
            ))}
          </div>
        ) : null}

        {shop.place.description ? (
          <p className="gear-up-shop-card__description">{shop.place.description}</p>
        ) : null}

        <div className="gear-up-shop-card__source">
          <span>{sourceLabel(shop)}</span>
          <a className="gear-up-shop-card__link" href={`/athletes/gear-up/shops/${shop.place.id}`}>
            View Shop
          </a>
        </div>
      </div>
    </article>
  );
}
