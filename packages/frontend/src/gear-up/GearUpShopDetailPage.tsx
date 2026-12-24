import { HoomaBackIcon } from "@hooma/ui/shell";
import { useAthletesText, type AthletesTranslate } from "../athletes/use-athletes-text";
import { useEffect, useMemo, useState } from "react";
import {
  type GearUpPaymentMethod,
  type GearUpProduct,
  type PublicGearUpShop,
} from "@hooma/contracts/gear-up";
import { useHoomaFrontend } from "../context";
import { PlaceGallery } from "../places/PlaceGallery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { GearUpShopVenueDirections } from "./GearUpShopVenueDirections";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";
import { PhoneIcon, PinIcon } from "../ui/HoomaIcons";
import { createGearUpApi } from "./api";
import { GearUpProductPreviewCard } from "./GearUpProductPreviewCard";
import { useGearUpCoverUrls } from "./useGearUpCoverUrls";

const PAYMENT_LABELS = {
  CASH: "cash",
  CRYPTO: "crypto",
  CARD_BY_PHONE: "cardByPhone",
} as const satisfies Record<GearUpPaymentMethod, string>;

function provenanceLabel(shop: PublicGearUpShop, t: AthletesTranslate): string {
  return shop.place.submissionOrigin === "OWNER" ? t("byOwner") : "FanHub";
}

export function GearUpShopDetailPage({ placeId }: { readonly placeId: string }) {
  const { t, language } = useAthletesText();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createGearUpApi(transport), [transport]);
  const [shop, setShop] = useState<PublicGearUpShop | null>(null);
  const [products, setProducts] = useState<GearUpProduct[]>([]);
  const covers = useGearUpCoverUrls(api);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [showAll, setShowAll] = useState(false);

  // Entry point only: the server's ownership check decides; any failure simply hides the link.
  useEffect(() => {
    let active = true;
    setCanManage(false);
    setShowAll(false);
    void api
      .getManagedShop(placeId)
      .then(() => {
        if (active) setCanManage(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, placeId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([api.getShop(placeId), api.listShopProducts(placeId)])
      .then(([shopResult, productResult]) => {
        if (!active) return;
        setShop(shopResult);
        setProducts(productResult);
      })
      .catch((reason) => {
        if (active)
          setError(reason instanceof Error ? reason.message : "Unable to load Gear Up shop");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, placeId]);

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingShop")}</p>
      </div>
    );
  if (error)
    return (
      <div className="hooma-lane--content">
        <p className="error">{language === "en" ? error : t("loadShopError")}</p>
      </div>
    );
  if (!shop)
    return (
      <div className="hooma-lane--content">
        <p className="error">{t("shopNotFound")}</p>
      </div>
    );

  const featuredProducts = products.filter((product) => product.featuredAt);
  // Featured products lead the shop; See all reveals the rest of the same eligible list.
  const hasMore = featuredProducts.length > 0 && products.length > featuredProducts.length;
  const visibleProducts = featuredProducts.length && !showAll ? featuredProducts : products;
  const location = [shop.place.houma, shop.place.city].filter(Boolean).join(" · ");
  const hasGallery = shop.place.images.length > 0 || Boolean(shop.place.imageUrl);

  return (
    <section className="gear-up-shop-detail">
      <div className="hooma-lane--content">
        <a className="hooma-back-link" href="/athletes/gear-up">
          <HoomaBackIcon />
          {t("backGear")}
        </a>
      </div>

      {hasGallery ? (
        <div className="hooma-lane--media">
          <PlaceGallery place={shop.place} />
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <header className="gear-up-shop-detail__hero">
          <div className="gear-up-shop-detail__heading">
            <p className="gear-up-shop-detail__eyebrow">
              {language === "en"
                ? shop.offerTypes.join(" · ")
                : shop.offerTypes
                    .map((offer) => t(offer === "GEAR" ? "gear" : "sportswear"))
                    .join(" · ")}
            </p>
            <div className="gear-up-shop-detail__title-row">
              <h1>{shop.place.name}</h1>
              {shop.verifiedOwner ? <span>{t("verifiedOwner")}</span> : null}
            </div>
            <p className="gear-up-shop-detail__location">
              <PinIcon size={18} />
              {location || shop.place.address}
            </p>
            <p className="gear-up-shop-detail__inline-list">
              {shop.sports.map((sport) => t(`sport${sport}`)).join(" · ")}
            </p>
            <p className="gear-up-shop-detail__source">{provenanceLabel(shop, t)}</p>
          </div>

          <div className="gear-up-shop-detail__actions">
            {shop.place.phone ? (
              <a href={`tel:${shop.place.phone}`}>
                <PhoneIcon size={18} />
                {t("callShop")}
              </a>
            ) : null}
            {hasMapCoordinates(shop.place) ? (
              <a href="#gear-up-shop-directions">{t("directions")}</a>
            ) : (
              <a href={openStreetMapHref(shop.place)} target="_blank" rel="noreferrer">
                OpenStreetMap
              </a>
            )}
            {shop.place.websiteUrl ? (
              <a href={shop.place.websiteUrl} target="_blank" rel="noreferrer">
                {t("website")}
              </a>
            ) : null}
          </div>
        </header>
      </div>

      <div className="hooma-lane--content" id="gear-up-shop-directions">
        {hasMapCoordinates(shop.place) ? (
          <GearUpShopVenueDirections placeId={shop.place.id} />
        ) : (
          <PlaceLocationMap place={shop.place} onDemand markerSrc="/brand/map-pin-gearup.svg" />
        )}
      </div>

      {shop.paymentMethods.length ? (
        <div className="hooma-lane--content">
          <section className="gear-up-shop-detail__section">
            <h2>{t("paymentAccepted")}</h2>
            <p className="gear-up-shop-detail__inline-list">
              {shop.paymentMethods.map((method) => t(PAYMENT_LABELS[method])).join(" · ")}
            </p>
          </section>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <section className="gear-up-shop-detail__section">
          <h2>{t("findInShop")}</h2>
          <p className="gear-up-shop-detail__inline-list">
            {shop.categories.map((category) => t(`category${category}`)).join(" · ")}
          </p>
        </section>
      </div>

      <div className="hooma-lane--content">
        <section className="gear-up-shop-detail__section">
          <div className="gear-up-shop-detail__section-heading">
            <h2>{featuredProducts.length && !showAll ? t("featuredProducts") : t("products")}</h2>
            {canManage ? (
              <a
                className="gear-up-add-store-link"
                href={`/athletes/gear-up/shops/${shop.place.id}/manage`}
              >
                {t("manageProducts")}
              </a>
            ) : null}
          </div>

          {visibleProducts.length ? (
            <>
              <div className={showAll ? "gear-up-product-grid" : "gear-up-product-rail"}>
                {visibleProducts.map((product) => (
                  <GearUpProductPreviewCard
                    key={product.id}
                    product={product}
                    imageUrl={covers.urlFor(product)}
                    onNearViewport={() => covers.resolve(product)}
                    onImageError={() => covers.imageFailed(product)}
                    productHref={`/athletes/gear-up/products/${product.id}`}
                  />
                ))}
              </div>
              {hasMore ? (
                <button
                  type="button"
                  className="gear-up-text-action"
                  aria-expanded={showAll}
                  onClick={() => setShowAll((value) => !value)}
                >
                  {showAll ? t("featuredOnly") : t("seeAllProducts", { count: products.length })}
                </button>
              ) : null}
            </>
          ) : (
            <div className="gear-up-shop-detail__empty-products">
              <h3>{t("shopEmpty")}</h3>
              <p>{t("checkBack")}</p>
              <div>
                {shop.place.phone ? <a href={`tel:${shop.place.phone}`}>{t("callShop")}</a> : null}
                <a href={openStreetMapHref(shop.place)} target="_blank" rel="noreferrer">
                  {t("viewOsm")}
                </a>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="hooma-lane--content">
        <section className="gear-up-shop-detail__section">
          <h2>{t("aboutShop")}</h2>
          <p className="gear-up-shop-detail__description">
            {shop.place.description || t("noShopDescription")}
          </p>
          <p className="gear-up-shop-detail__address">{shop.place.address}</p>
        </section>
      </div>
    </section>
  );
}
