import {
  VENUE_SALE_UNITS,
  saleSettings,
  venueSaleUnits,
  venueCurrencies,
  type VenueActivityDefinition,
  type VenueExtra,
  type VenueKind,
  type VenueListingInput,
  type VenueOption,
  type VenueResource,
  type VenueSchedule,
} from "@hooma/contracts/venues";
import type { ChangeEvent } from "react";
import type { ListingChange } from "./ListingCapabilities";
import { venuePayments } from "./venue-catalogue";
import { useVenuesText, type VenuesText } from "./use-venues-text";

type SaleUnit = keyof typeof VENUE_SALE_UNITS;
const saleDefaults: Record<VenueKind, SaleUnit> = {
  RENTAL: "SLOT_60M",
  GYM: "MONTHLY_30_DAYS",
  CLASS: "SLOT_60M",
};
export function newResource(kind: VenueKind): VenueResource {
  return { id: crypto.randomUUID(), name: "", capacity: 1, exclusive: kind === "RENTAL" };
}

export function newOption(
  kind: VenueKind,
  resource: VenueResource,
  suggested?: string,
): VenueOption {
  return {
    id: crypto.randomUUID(),
    resourceId: resource.id,
    name: "",
    ...saleSettings(
      suggested && suggested in VENUE_SALE_UNITS ? (suggested as SaleUnit) : saleDefaults[kind],
    ),
    maxUnits: 1,
    minQuantity: 1,
    maxQuantity: kind === "GYM" ? 1 : resource.capacity,
    priceMinor: 0,
    rateBasis: kind === "RENTAL" ? "BOOKING" : "PERSON",
  };
}

export function newSchedule(resourceId: string): VenueSchedule {
  return { resourceId, weekday: 0, startMinute: 540, endMinute: 1020 };
}

function numeric(event: ChangeEvent<HTMLInputElement>) {
  const value = event.currentTarget.valueAsNumber;
  return Number.isFinite(value) ? value : 0;
}

export function NumberField({
  label,
  value,
  min,
  max,
  onChange,
  required = true,
}: {
  readonly label: string;
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly required?: boolean;
}) {
  return (
    <label className="hooma-touch-field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        required={required}
        value={value || ""}
        onChange={(event) => onChange(numeric(event))}
      />
    </label>
  );
}

function CashField({
  currency,
  value,
  onChange,
}: {
  readonly currency: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  const { t } = useVenuesText();
  const exponent = currency
    ? (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2)
    : 2;
  const scale = 10 ** exponent;
  return (
    <label className="hooma-touch-field">
      {t("price")} {currency}
      <input
        type="number"
        min={0}
        max={10_000_000 / scale}
        step={1 / scale}
        inputMode="decimal"
        required
        key={currency}
        defaultValue={value / scale}
        onChange={(event) => onChange(Math.round(numeric(event) * scale))}
      />
    </label>
  );
}

export function ResourceSelect({
  resources,
  selected,
  onChange,
  t,
}: {
  readonly resources: VenueResource[];
  readonly selected: string;
  readonly onChange: (id: string) => void;
  readonly t: VenuesText;
}) {
  return (
    <label className="hooma-touch-field">
      {t("resource")}
      <select required value={selected} onChange={(event) => onChange(event.currentTarget.value)}>
        <option value="">{t("choose")}</option>
        {resources.map((resource, index) => (
          <option key={resource.id} value={resource.id}>
            {resource.name || `${t("resource")} ${index + 1}`}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ListingPrices({
  draft,
  activity,
  update,
  part = "offers",
}: {
  readonly draft: VenueListingInput;
  readonly activity?: VenueActivityDefinition | undefined;
  readonly update: ListingChange;
  readonly part?: "currency" | "payment" | "offers";
}) {
  const { t, catalogue } = useVenuesText();
  const [resource] = draft.resources;
  const allowed = venueSaleUnits(draft.kind, activity, draft.attributes["class-format"]);

  function change(index: number, patch: Partial<VenueOption>) {
    update({
      options: draft.options.map((option, position) =>
        index === position ? { ...option, ...patch } : option,
      ),
    });
  }
  if (part === "currency")
    return (
      <label className="hooma-touch-field">
        {t("currency")}
        <select
          required
          value={draft.currency}
          onChange={(event) => update({ currency: event.currentTarget.value })}
        >
          <option value="">{t("choose")}</option>
          {venueCurrencies.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </select>
      </label>
    );
  if (part === "payment")
    return (
      <div className="venues-editor">
        <fieldset>
          <legend>{t("paymentMethods")}</legend>
          {venuePayments.map((method) => (
            <label className="venues-check" key={method}>
              <input
                type="checkbox"
                checked={draft.paymentMethods.includes(method)}
                onChange={(event) =>
                  update({
                    paymentMethods: event.currentTarget.checked
                      ? [...draft.paymentMethods, method]
                      : draft.paymentMethods.filter((value) => value !== method),
                  })
                }
              />
              {t(method)}
            </label>
          ))}
        </fieldset>
        <input
          className="venues-validity"
          required
          tabIndex={-1}
          aria-label={t("paymentMethods")}
          value={draft.paymentMethods.join(",")}
          onChange={() => undefined}
        />
      </div>
    );
  return (
    <div className="venues-editor">
      {draft.options.map((option, index) => {
        const unit = option.catalogueUnit ?? "";
        const choices = allowed;
        const capacity =
          draft.resources.find(({ id }) => id === option.resourceId)?.capacity ?? 500;
        return (
          <fieldset key={option.id}>
            <legend>
              {t("offer")} {index + 1}
            </legend>
            <label className="hooma-touch-field">
              {t("name")}
              <input
                required
                maxLength={160}
                value={option.name}
                onChange={(event) => change(index, { name: event.currentTarget.value })}
              />
            </label>
            <ResourceSelect
              resources={draft.resources}
              selected={option.resourceId}
              t={t}
              onChange={(resourceId) => change(index, { resourceId })}
            />
            <label className="hooma-touch-field">
              {t("unit")}
              <select
                required
                value={choices.some((choice) => choice === unit) ? unit : ""}
                onChange={(event) => {
                  const selected = choices.find((choice) => choice === event.currentTarget.value);
                  if (selected)
                    change(index, {
                      ...saleSettings(selected),
                      includedVisits: undefined,
                      ...(draft.kind === "GYM"
                        ? { maxUnits: 1, minQuantity: 1, maxQuantity: 1 }
                        : {}),
                    });
                }}
              >
                <option value="">{t("choose")}</option>
                {choices.map((name) => (
                  <option key={name} value={name}>
                    {catalogue(VENUE_SALE_UNITS[name].label)}
                  </option>
                ))}
              </select>
            </label>
            {unit === "CUSTOM_SLOT" || !unit ? (
              <NumberField
                label={t("duration")}
                value={option.durationMinutes}
                min={1}
                max={10080}
                onChange={(durationMinutes) => change(index, { durationMinutes })}
              />
            ) : null}
            {option.unit === "VISIT_PACK" ? (
              <NumberField
                label={t("visits")}
                value={option.includedVisits}
                min={1}
                max={1000}
                onChange={(includedVisits) => change(index, { includedVisits })}
              />
            ) : null}
            {draft.kind !== "GYM" ? (
              <>
                <NumberField
                  label={t("maxUnits")}
                  value={option.maxUnits}
                  min={1}
                  max={14}
                  onChange={(maxUnits) => change(index, { maxUnits })}
                />
                <NumberField
                  label={t("minGroup")}
                  value={option.minQuantity}
                  min={1}
                  max={capacity}
                  onChange={(minQuantity) => change(index, { minQuantity })}
                />
                <NumberField
                  label={t("maxGroup")}
                  value={option.maxQuantity}
                  min={option.minQuantity}
                  max={capacity}
                  onChange={(maxQuantity) => change(index, { maxQuantity })}
                />
              </>
            ) : null}
            <CashField
              currency={draft.currency}
              value={option.priceMinor}
              onChange={(priceMinor) => change(index, { priceMinor })}
            />
            <label className="hooma-touch-field">
              {t("priceBasis")}
              <select
                value={option.rateBasis}
                onChange={(event) =>
                  change(index, {
                    rateBasis: event.currentTarget.value as VenueOption["rateBasis"],
                  })
                }
              >
                <option value="BOOKING">{t("BOOKING")}</option>
                <option value="PERSON">{t("PERSON")}</option>
              </select>
            </label>
            {draft.options.length > 1 ? (
              <button
                type="button"
                className="hooma-touch-action"
                onClick={() =>
                  update({ options: draft.options.filter((_, position) => position !== index) })
                }
              >
                {t("remove")}
              </button>
            ) : null}
          </fieldset>
        );
      })}
      <button
        type="button"
        className="hooma-touch-action"
        disabled={!resource || draft.options.length >= 48}
        onClick={() => {
          if (resource)
            update({ options: [...draft.options, newOption(draft.kind, resource, allowed[0])] });
        }}
      >
        {t("addOffer")}
      </button>
    </div>
  );
}

export function ListingExtras({
  draft,
  activity,
  update,
}: {
  readonly draft: VenueListingInput;
  readonly activity?: VenueActivityDefinition | undefined;
  readonly update: ListingChange;
}) {
  const { t, catalogue } = useVenuesText();
  function add(name = "") {
    update({
      extras: [
        ...draft.extras,
        { id: crypto.randomUUID(), name, priceMinor: 0, rateBasis: "BOOKING" },
      ],
    });
  }
  function change(id: string, patch: Partial<VenueExtra>) {
    update({ extras: draft.extras.map((item) => (item.id === id ? { ...item, ...patch } : item)) });
  }
  return (
    <div className="venues-editor">
      {activity?.suggestedExtras.length ? (
        <div className="venues-row">
          {activity.suggestedExtras.map((name) => (
            <button
              key={name}
              type="button"
              className="hooma-touch-action"
              disabled={
                draft.extras.some((item) => item.name === name) || draft.extras.length >= 30
              }
              onClick={() => add(name)}
            >
              {catalogue(name)}
            </button>
          ))}
        </div>
      ) : null}
      {draft.extras.map((extra) => (
        <fieldset key={extra.id}>
          <legend>{t("extra")}</legend>
          <label className="hooma-touch-field">
            {t("name")}
            <input
              required
              maxLength={160}
              value={extra.name}
              onChange={(event) => change(extra.id, { name: event.currentTarget.value })}
            />
          </label>
          <CashField
            currency={draft.currency}
            value={extra.priceMinor}
            onChange={(priceMinor) => change(extra.id, { priceMinor })}
          />
          <label className="hooma-touch-field">
            {t("priceBasis")}
            <select
              value={extra.rateBasis}
              onChange={(event) =>
                change(extra.id, {
                  rateBasis: event.currentTarget.value as VenueExtra["rateBasis"],
                })
              }
            >
              {(["BOOKING", "PERSON", "UNIT"] as const).map((value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </label>
          <label className="venues-check">
            <input
              type="checkbox"
              checked={extra.requiresSizing ?? false}
              onChange={(event) =>
                change(extra.id, { requiresSizing: event.currentTarget.checked })
              }
            />
            {catalogue("Equipment sizing required")}
          </label>
          <button
            type="button"
            className="hooma-touch-action"
            onClick={() => update({ extras: draft.extras.filter(({ id }) => id !== extra.id) })}
          >
            {t("remove")}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="hooma-touch-action"
        disabled={draft.extras.length >= 30}
        onClick={() => add()}
      >
        {t("addExtra")}
      </button>
      <label className="hooma-touch-field">
        {t("instructions")}
        <textarea
          maxLength={2000}
          value={draft.instructions}
          rows={3}
          onChange={(event) => update({ instructions: event.currentTarget.value })}
        />
      </label>
    </div>
  );
}
