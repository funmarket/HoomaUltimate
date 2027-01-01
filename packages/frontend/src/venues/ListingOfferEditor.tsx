import {
  VENUE_SALE_UNITS,
  saleSettings,
  venueCurrencies,
  type VenueKind,
  type VenueListingInput,
  type VenueOption,
  type VenueResource,
  type VenueSaleUnit,
} from "@hooma/contracts/venues";
import { venuePayments } from "./venue-catalogue";
import { useVenuesText } from "./use-venues-text";
import type { ListingChange } from "./ListingCapabilities";
import { VenueAnswer } from "./VenueAnswer";
const defaults: Record<VenueKind, VenueSaleUnit> = {
  RENTAL: "SLOT_60M",
  GYM: "MONTHLY_30_DAYS",
  CLASS: "SLOT_60M",
};
export function newResource(kind: VenueKind): VenueResource {
  return {
    id: crypto.randomUUID(),
    name: "",
    capacity: kind === "GYM" ? 1 : 4,
    exclusive: kind === "RENTAL",
  };
}
export function newOption(
  kind: VenueKind,
  resource: VenueResource,
  suggested?: string,
): VenueOption {
  const unit =
    suggested && Object.hasOwn(VENUE_SALE_UNITS, suggested)
      ? (suggested as VenueSaleUnit)
      : defaults[kind];
  return {
    id: crypto.randomUUID(),
    resourceId: resource.id,
    name: VENUE_SALE_UNITS[unit].label,
    ...saleSettings(unit),
    maxUnits: 1,
    minQuantity: 1,
    maxQuantity: kind === "GYM" ? 1 : resource.capacity,
    priceMinor: 0,
    rateBasis: kind === "RENTAL" ? "BOOKING" : "PERSON",
    ...(unit === "MULTI_ENTRY_PACK" ? { includedVisits: 1 } : {}),
  };
}
export function ListingPrices({
  draft,
  update,
  part,
}: {
  readonly draft: VenueListingInput;
  readonly update: ListingChange;
  readonly part: "currency" | "payment";
}) {
  const { t } = useVenuesText();
  if (part === "currency")
    return (
      <label className="venue-prototype-field">
        <select
          required
          aria-label={t("currency")}
          value={draft.currency}
          onChange={(e) =>
            update({
              currency: e.currentTarget.value,
              options: draft.options.map((option) => ({ ...option, priceMinor: 0 })),
              extras: draft.extras.map((extra) => ({ ...extra, priceMinor: 0 })),
            })
          }
        >
          <option value="">{t("choose")}</option>
          {[...new Set(["EUR", "USD", "TND", "GBP", "JPY", "CNY", ...venueCurrencies])]
            .filter((value) => venueCurrencies.includes(value))
            .map((value) => (
              <option key={value}>{value}</option>
            ))}
        </select>
      </label>
    );
  return (
    <>
      <p className="venue-prototype-note">{t("offlinePaymentChoicesNote")}</p>
      <div className="venue-guide-choices">
        {venuePayments.map((method) => (
          <VenueAnswer
            key={method}
            selected={draft.paymentMethods.includes(method)}
            onClick={() =>
              update({
                paymentMethods: draft.paymentMethods.includes(method)
                  ? draft.paymentMethods.filter((value) => value !== method)
                  : [...draft.paymentMethods, method],
              })
            }
          >
            {t(method)}
          </VenueAnswer>
        ))}
      </div>
      <input
        className="venues-validity"
        required
        tabIndex={-1}
        aria-label={t("paymentMethods")}
        value={draft.paymentMethods.join(",")}
        onChange={() => undefined}
      />
    </>
  );
}
