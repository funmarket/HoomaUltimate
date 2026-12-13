import { useEffect, useRef } from "react";
import {
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  type GearUpProduct,
  type GearUpProductShopContext,
} from "@hooma/contracts/gear-up";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { GEAR_UP_SPORT_LABELS, distanceLabel, priceLabel } from "./presentation";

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
}) {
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
  const meta = [
    product.brand,
    ...product.sports.slice(0, 2).map((sport) => GEAR_UP_SPORT_LABELS[sport]),
    GEAR_UP_PRODUCT_CATEGORY_LABELS[product.category],
  ]
    .filter(Boolean)
    .join(" · ");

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
        {product.featuredAt ? <p className="gear-up-product-card__featured">Featured</p> : null}
        <p className="gear-up-product-card__price">{priceLabel(product)}</p>
        <h3 className="gear-up-product-card__title">
          {productHref ? <a href={productHref}>{product.title}</a> : product.title}
        </h3>
        {meta ? <p className="gear-up-product-card__meta">{meta}</p> : null}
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
