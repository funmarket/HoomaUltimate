import { useEffect, useMemo, useState } from "react";
import {
  GEAR_UP_PRODUCT_CATEGORY_LABELS,
  type GearUpProduct,
  type PublicGearUpShop,
} from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { hasMapCoordinates } from "../places/place-map-location";
import { PhoneIcon, PinIcon } from "../ui/HoomaIcons";
import { createGearUpApi } from "./api";
import { GEAR_UP_SPORT_LABELS } from "./presentation";

function priceLabel(product: GearUpProduct): string {
  if (product.price == null) return "Ask shop for current price";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: product.currency,
    maximumFractionDigits: 2,
  }).format(product.price);
}

export function GearUpProductDetailPage({ productId }: { readonly productId: string }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [product, setProduct] = useState<GearUpProduct | null>(null);
  const [shop, setShop] = useState<PublicGearUpShop | null>(null);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setActiveImage(0);

    void api
      .getProduct(productId)
      .then(async (productResult) => {
        const [shopResult, images] = await Promise.all([
          api.getShop(productResult.shopPlaceId),
          api.listProductImages(productResult.id),
        ]);
        const deliveries = await Promise.all(
          images.map(async (image) => {
            try {
              return (await api.productImageDelivery(productResult.id, image.id)).contentUrl;
            } catch {
              return "";
            }
          }),
        );
        if (!active) return;
        setProduct(productResult);
        setShop(shopResult);
        setImageUrls(deliveries.filter(Boolean));
      })
      .catch((reason) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load Gear Up product");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [api, productId]);

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading product…</p>
      </div>
    );
  if (error)
    return (
      <div className="hooma-lane--content">
        <p className="error">{error}</p>
      </div>
    );
  if (!product || !shop)
    return (
      <div className="hooma-lane--content">
        <p className="error">Gear Up product not found.</p>
      </div>
    );

  const location = [shop.place.houma, shop.place.city].filter(Boolean).join(" · ");

  return (
    <div className="hooma-lane--content">
      <section className="gear-up-product-detail">
        <a className="gear-up-shop-detail__back" href="/athletes/gear-up">
          ← Back to Products
        </a>

        <div className="gear-up-product-detail__layout">
          <section className="gear-up-product-detail__media" aria-label={`${product.title} photos`}>
            <div className="gear-up-product-detail__image">
              {imageUrls[activeImage] ? (
                <img src={imageUrls[activeImage]} alt={product.title} />
              ) : (
                <span>HOOMA</span>
              )}
              {product.featuredAt ? <strong>Featured</strong> : null}
              {imageUrls.length > 1 ? (
                <span className="gear-up-product-detail__counter">
                  {activeImage + 1} / {imageUrls.length}
                </span>
              ) : null}
            </div>
            {imageUrls.length > 1 ? (
              <div className="gear-up-product-detail__thumbs">
                {imageUrls.map((url, index) => (
                  <button
                    type="button"
                    key={url}
                    className={index === activeImage ? "is-active" : ""}
                    aria-label={`Show product photo ${index + 1}`}
                    onClick={() => setActiveImage(index)}
                  >
                    <img src={url} alt="" />
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          <section className="gear-up-product-detail__info">
            <div className="gear-up-product-detail__heading">
              <div>
                {product.brand ? (
                  <p className="gear-up-product-detail__brand">{product.brand}</p>
                ) : null}
                <h1>{product.title}</h1>
              </div>
              <strong className="gear-up-product-detail__price">{priceLabel(product)}</strong>
            </div>

            <div className="gear-up-product-detail__tags">
              {product.sports.map((sport) => (
                <span key={sport}>{GEAR_UP_SPORT_LABELS[sport]}</span>
              ))}
              <span>{GEAR_UP_PRODUCT_CATEGORY_LABELS[product.category]}</span>
            </div>

            <p className="gear-up-product-detail__description">{product.description}</p>

            <a
              className="gear-up-product-detail__shop"
              href={`/athletes/gear-up/shops/${shop.place.id}`}
            >
              {shop.place.imageUrl ? <img src={shop.place.imageUrl} alt="" /> : null}
              <span>
                <small>Available at</small>
                <strong>{shop.place.name}</strong>
                <em>
                  <PinIcon size={16} />
                  {location || shop.place.address}
                </em>
              </span>
              {shop.verifiedOwner ? <b>Verified Owner</b> : null}
            </a>

            <div className="gear-up-product-detail__actions">
              {shop.place.phone ? (
                <a href={`tel:${shop.place.phone}`}>
                  <PhoneIcon size={18} />
                  Call Shop
                </a>
              ) : null}
              {hasMapCoordinates(shop.place) ? (
                <a href={`/athletes/gear-up/shops/${shop.place.id}#gear-up-shop-directions`}>
                  Directions
                </a>
              ) : null}
              <a href={`/athletes/gear-up/shops/${shop.place.id}`}>View Shop</a>
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}
