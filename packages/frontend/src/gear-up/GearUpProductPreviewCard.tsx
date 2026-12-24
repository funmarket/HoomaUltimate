import { useAthletesText } from "../athletes/use-athletes-text";
import { useEffect, useRef } from "react";
import {
  type GearUpProduct,
  type GearUpProductCategory,
  type GearUpProductShopContext,
} from "@hooma/contracts/gear-up";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { distanceLabel, priceLabel } from "./presentation";
import { GearUpTagText } from "./GearUpTagText";

/**
 * A compact product tile. The whole tile opens the product through one stretched link on the
 * title, so there is no separate button; the store name stays its own link above that layer.
 */
export function GearUpProductPreviewCard({
  product,
  imageUrl,
  onNearViewport,
  onImageError,
  shop,
  productHref,
  shopHref,
  from,
  onSelectSport,
  onSelectCategory,
}: {
  readonly product: GearUpProduct;
  readonly imageUrl: string | null;
  /** Called once when the tile nears the viewport, so covers are only resolved for tiles reached. */
  readonly onNearViewport?: () => void;
  /** Called when the cover fails to load so an expired delivery URL can be resolved again. */
  readonly onImageError?: () => void;
  readonly shop?: GearUpProductShopContext;
  readonly productHref?: string;
  readonly shopHref?: string;
  /** Device position for the display-only shop distance label. */
  readonly from?: GeographicCoordinates | null;
  /** When the surrounding page owns a discovery filter, sport and category become filter text. */
  readonly onSelectSport?: (sport: AthletesSport) => void;
  readonly onSelectCategory?: (category: GearUpProductCategory) => void;
}) {
  const { t } = useAthletesText();
  const tileRef = useRef<HTMLElement | null>(null);
  const nearViewport = useRef(onNearViewport);
  nearViewport.current = onNearViewport;
  useEffect(() => {
    if (!nearViewport.current) return;
    if (typeof IntersectionObserver === "undefined" || !tileRef.current) {
      nearViewport.current();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        nearViewport.current?.();
      },
      { rootMargin: "240px" },
    );
    observer.observe(tileRef.current);
    return () => observer.disconnect();
  }, []);

  const distance = shop ? distanceLabel(from, shop) : null;
  const sports = product.sports.slice(0, 2);
  const tags = [
    ...sports.map((sport) => ({
      key: sport,
      label: t(`sport${sport}`),
      select: onSelectSport ? () => onSelectSport(sport) : undefined,
    })),
    {
      key: product.category,
      label: t(`category${product.category}`),
      select: onSelectCategory ? () => onSelectCategory(product.category) : undefined,
    },
  ];

  return (
    <article className="gear-up-product-card" ref={tileRef}>
      <div className="gear-up-product-card__media">
        {imageUrl ? (
          <img src={imageUrl} alt="" loading="lazy" decoding="async" onError={onImageError} />
        ) : (
          <span className="gear-up-product-card__placeholder">HOOMA</span>
        )}
      </div>
      <div className="gear-up-product-card__body">
        {product.featuredAt ? (
          <p className="gear-up-product-card__featured">{t("featured")}</p>
        ) : null}
        <p className="gear-up-product-card__price">
          {product.price == null ? t("priceOnRequest") : priceLabel(product)}
        </p>
        <h3 className="gear-up-product-card__title">
          {productHref ? <a href={productHref}>{product.title}</a> : product.title}
        </h3>
        <p className="gear-up-product-card__meta">
          {product.brand ? <span>{product.brand}</span> : null}
          <GearUpTagText tags={tags} leading={Boolean(product.brand)} />
        </p>
        {shop ? (
          <p className="gear-up-product-card__store">
            {shopHref ? <a href={shopHref}>{shop.name}</a> : <span>{shop.name}</span>}
            {distance ? <span className="gear-up-distance"> · {distance}</span> : null}
          </p>
        ) : null}
      </div>
    </article>
  );
}
