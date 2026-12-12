import {
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  type GearUpProduct,
  type GearUpProductShopContext,
} from "@hooma/contracts/gear-up";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { GEAR_UP_SPORT_LABELS, distanceLabel } from "./presentation";

function priceLabel(product: GearUpProduct): string {
  if (product.price == null) return "Ask shop for current price";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: product.currency,
    maximumFractionDigits: 2,
  }).format(product.price);
}

export function GearUpProductPreviewCard({
  product,
  imageUrl,
  shop,
  productHref,
  shopHref,
  from,
}: {
  readonly product: GearUpProduct;
  readonly imageUrl: string | null;
  readonly shop?: GearUpProductShopContext;
  readonly productHref?: string;
  readonly shopHref?: string;
  /** Device position for the display-only shop distance label. */
  readonly from?: GeographicCoordinates | null;
}) {
  const distance = shop ? distanceLabel(from, shop) : null;
  return (
    <article className="gear-up-product-preview">
      <div className="gear-up-product-preview__media">
        {imageUrl ? <img src={imageUrl} alt="" /> : <span>HOOMA</span>}
        {product.featuredAt ? (
          <strong className="gear-up-product-preview__featured">Featured</strong>
        ) : null}
      </div>
      <div className="gear-up-product-preview__body">
        {shop ? (
          <a
            className="gear-up-product-preview__shop"
            href={shopHref}
            aria-label={shopHref ? `View Shop ${shop.name}` : undefined}
          >
            <strong>{shop.name}</strong>
            <span>{[shop.houma, shop.city].filter(Boolean).join(" · ") || shop.address}</span>
            {distance ? <span className="gear-up-distance">{distance}</span> : null}
          </a>
        ) : null}
        {product.brand ? <p className="gear-up-product-preview__brand">{product.brand}</p> : null}
        <h3>{product.title}</h3>
        <div className="gear-up-product-preview__meta">
          {product.sports.slice(0, 2).map((sport) => (
            <span key={sport}>{GEAR_UP_SPORT_LABELS[sport]}</span>
          ))}
          <span>{GEAR_UP_PRODUCT_CATEGORY_LABELS[product.category]}</span>
        </div>
        <strong className="gear-up-product-preview__price">{priceLabel(product)}</strong>
        {productHref ? (
          <div className="gear-up-product-preview__actions">
            <a href={productHref}>View Product</a>
          </div>
        ) : null}
      </div>
    </article>
  );
}
