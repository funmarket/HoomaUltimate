import type {
  RideOfferCompensationTerms,
  RideRequestCompensationTerms,
} from "@hooma/contracts/rides";
import type { RideText } from "./use-ride-text";
import { minorUnitsToAmountLabel } from "./ride-money";

type RideCompensationBadgeProps = {
  readonly terms: RideOfferCompensationTerms | RideRequestCompensationTerms;
  readonly mode?: "offer" | "request";
  readonly translate?: RideText;
};

export function RideCompensationBadge({
  terms,
  mode = "offer",
  translate,
}: RideCompensationBadgeProps) {
  if (terms.type === "FREE") {
    return (
      <span className="ride-compensation ride-compensation--free">
        {translate?.("free") ?? "FREE"}
      </span>
    );
  }

  const suffix = "basis" in terms ? (terms.basis === "PER_SEAT" ? " / SEAT" : " TOTAL") : "";
  const prefix = mode === "request" ? "OFFERING " : "";
  const amount = minorUnitsToAmountLabel(terms.amountMinor, terms.currency);
  const label =
    "basis" in terms && translate
      ? translate(terms.basis === "PER_SEAT" ? "perSeat" : "total", { amount })
      : amount;

  return (
    <span className="ride-compensation">
      {translate
        ? mode === "request"
          ? translate("offering", { amount: label })
          : label
        : `${prefix}${amount}${suffix}`}
    </span>
  );
}
