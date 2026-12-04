import { Link } from "react-router-dom";
import type { RideProductId } from "@hooma/contracts/ride-products";
import { RideControlIcon } from "./RideControlIcon";
import { rideProductCopy, rideProductEntryHref } from "./ride-product-presentation";

const venueProducts = ["MATCHDAY_RIDE", "HOOMA_RIDE"] as const;
const communityProducts = ["ON_MY_WAY", "SPLIT_GAS", "REQUEST_RIDE", "PICK_ME_UP"] as const;

function RideProductIconSlot({ product }: { product: RideProductId }) {
  // The Product Owner supplies artwork separately. No substitute glyph or asset.
  return <span className="ride-hub__icon-slot" data-ride-icon-slot={product} aria-hidden="true" />;
}

function RideProductTile({
  product,
  compact = false,
}: {
  product: RideProductId;
  compact?: boolean;
}) {
  const { title, description } = rideProductCopy[product];
  const href = rideProductEntryHref(product);
  const className = `ride-hub__product${compact ? " ride-hub__product--compact" : ""}`;
  const contents = (
    <>
      <RideProductIconSlot product={product} />
      <span className="ride-hub__product-copy">
        <strong>{title}</strong>
        <small>{description}</small>
        {!href ? <small className="ride-hub__unavailable">Not available yet</small> : null}
      </span>
      {!compact && href ? <RideControlIcon name="chevronRight" size={20} /> : null}
    </>
  );
  return href ? (
    <Link className={className} data-ride-product={product} to={href}>
      {contents}
    </Link>
  ) : (
    <button type="button" className={className} data-ride-product={product} disabled>
      {contents}
    </button>
  );
}

export function RideFeatureGrid() {
  return (
    <section className="ride-hub__products" aria-label="Ride products">
      {venueProducts.map((product) => (
        <RideProductTile product={product} key={product} />
      ))}
      <div className="ride-hub__product-grid">
        {communityProducts.map((product) => (
          <RideProductTile product={product} compact key={product} />
        ))}
      </div>
      <RideProductTile product="RIDE_SERVICE" />
    </section>
  );
}
