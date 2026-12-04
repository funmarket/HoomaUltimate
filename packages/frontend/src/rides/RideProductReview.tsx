import type { RideProductDraft } from "./ride-product-draft";
import { rideProductCopy } from "./ride-product-presentation";
import { formatRideTime } from "./ride-view-model";

export function RideProductReview({
  draft,
  photo,
}: {
  draft: RideProductDraft;
  photo: File | null;
}) {
  const offer = draft.actor === "OFFER";
  const { compensation, destination, privateLocation } = draft;
  const vehicle = [draft.vehicleColor, draft.vehicleMake, draft.vehicleModel]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" ");
  const terms =
    compensation.kind === "FREE"
      ? "Free"
      : `${compensation.amount.trim()} ${compensation.currency}${
          offer ? (compensation.basis === "PER_SEAT" ? " per seat" : " total") : " offered"
        }${compensation.kind === "SPLIT_GAS" ? " · Split Gas" : ""}`;
  const rows: [string, string][] = [
    ["Product", rideProductCopy[draft.productId].title],
    ["Type", offer ? "Offer seats" : "Request a lift"],
    [offer ? "Public origin area" : "Public pickup area", draft.areaLabel.trim()],
    [offer ? "Private origin" : "Private pickup", privateLocation?.label ?? "Not supplied"],
    [
      "Destination",
      destination.type === "PLACE"
        ? (destination.selectionLabel ?? "Selected place")
        : destination.customDestinationLabel.trim(),
    ],
    ["Departure", formatRideTime(new Date(draft.departureAt).toISOString())],
    [offer ? "Seats" : "Passengers", draft.seats],
    ["Compensation", terms],
  ];
  if (destination.matchEventId) rows.push(["Match", destination.matchEventLabel ?? "Saved match"]);
  if (!offer) {
    rows.push(
      ["Audience", draft.audienceLabel],
      ["Expires", formatRideTime(new Date(draft.expiryAt).toISOString())],
    );
  } else {
    if (vehicle) rows.push(["Vehicle", vehicle]);
    if (photo) rows.push(["Vehicle photo", photo.name]);
    if (draft.waypoints.length) {
      rows.push(["Waypoints", draft.waypoints.map((waypoint) => waypoint.areaLabel).join(" → ")]);
    }
  }
  if (draft.note.trim()) rows.push(["Notes", draft.note.trim()]);
  return (
    <>
      <p>Exact origin or pickup details aren’t part of the public area shown above.</p>
      <dl className="ride-product-form__review">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
