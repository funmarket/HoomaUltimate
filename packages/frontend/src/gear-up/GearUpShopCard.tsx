import { useAthletesText, type AthletesTranslate } from "../athletes/use-athletes-text";
import { useState } from "react";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { type GearUpProductCategory, type PublicGearUpShop } from "@hooma/contracts/gear-up";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { PinIcon } from "../ui/HoomaIcons";
import { distanceLabel } from "./presentation";
import { GearUpTagText } from "./GearUpTagText";

function locationLabel(shop: PublicGearUpShop): string {
  return [shop.place.houma, shop.place.city].filter(Boolean).join(" · ") || shop.place.address;
}

function sourceLabel(shop: PublicGearUpShop, t: AthletesTranslate): string {
  const origin = shop.place.submissionOrigin === "OWNER" ? t("byOwner") : t("fanSubmission");
  return shop.verifiedOwner ? t("verifiedSource", { origin }) : origin;
}

function offerLabel(shop: PublicGearUpShop, t: AthletesTranslate): string {
  const hasSportswear = shop.offerTypes.includes("SPORTSWEAR");
  const hasGear = shop.offerTypes.includes("GEAR");
  if (hasSportswear && hasGear) return `${t("sportswear")} · ${t("gear")}`;
  if (hasGear) return t("gear");
  return t("sportswear");
}

/**
 * A store listing. The whole card opens the shop through one stretched link on its name; sports
 * and categories are compact filter text that reuses the page's discovery filter.
 */
export function GearUpShopCard({
  shop,
  from,
  onSelectSport,
  onSelectCategory,
}: {
  readonly shop: PublicGearUpShop;
  /** Device position for the display-only distance label. */
  readonly from?: GeographicCoordinates | null;
  readonly onSelectSport?: (sport: AthletesSport) => void;
  readonly onSelectCategory?: (category: GearUpProductCategory) => void;
}) {
  const { t } = useAthletesText();
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const distance = distanceLabel(from, shop.place);
  const tags = [
    ...shop.sports.map((sport) => ({
      key: sport,
      label: t(`sport${sport}`),
      select: onSelectSport ? () => onSelectSport(sport) : undefined,
    })),
    ...shop.categories.map((category) => ({
      key: category,
      label: t(`category${category}`),
      select: onSelectCategory ? () => onSelectCategory(category) : undefined,
    })),
  ];

  return (
    <article className="gear-up-shop-card">
      <div className="gear-up-shop-card__media">
        {shop.place.imageUrl && shop.place.imageUrl !== failedImage ? (
          <img
            src={shop.place.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailedImage(shop.place.imageUrl)}
          />
        ) : (
          <span className="gear-up-shop-card__placeholder">HOOMA</span>
        )}
      </div>

      <div className="gear-up-shop-card__body">
        <h2 className="gear-up-shop-card__title">
          <a href={`/athletes/gear-up/shops/${shop.place.id}`}>{shop.place.name}</a>
        </h2>
        <p className="gear-up-shop-card__eyebrow">{offerLabel(shop, t)}</p>
        <p className="gear-up-shop-card__location">
          <PinIcon size={14} />
          <span>{locationLabel(shop)}</span>
          {distance ? <span className="gear-up-distance"> · {distance}</span> : null}
        </p>
        {tags.length ? (
          <p className="gear-up-shop-card__tags">
            <GearUpTagText tags={tags} />
          </p>
        ) : null}
        {shop.place.description ? (
          <p className="gear-up-shop-card__description">{shop.place.description}</p>
        ) : null}
        <p className="gear-up-shop-card__source">{sourceLabel(shop, t)}</p>
      </div>
    </article>
  );
}
