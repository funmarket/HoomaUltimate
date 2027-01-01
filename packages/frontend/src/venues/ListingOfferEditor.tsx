import {
  VENUE_SALE_UNITS,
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
const longUnits: Partial<Record<SaleUnit, { unit: VenueOption["unit"]; days: number }>> = {
  DAY_PASS: { unit: "DAY_PASS", days: 1 },
  MULTI_ENTRY_PACK: { unit: "VISIT_PACK", days: 30 },
  MONTHLY_30_DAYS: { unit: "MEMBERSHIP", days: 30 },
  QUARTERLY: { unit: "MEMBERSHIP", days: 90 },
  ANNUAL: { unit: "MEMBERSHIP", days: 365 },
  PER_NIGHT: { unit: "NIGHT", days: 1 },
  MULTI_DAY: { unit: "CAMP", days: 1 },
};

export function saleSettings(
  key: SaleUnit,
): Pick<VenueOption, "unit" | "durationMinutes" | "catalogueUnit"> {
  const long = longUnits[key];
  return {
    catalogueUnit: key,
    unit: long?.unit ?? "SESSION",
    durationMinutes: long ? long.days * 1440 : (VENUE_SALE_UNITS[key].minutes ?? 60),
  };
}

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
    maxQuantity: resource.capacity,
    priceMinor: 0,
    rateBasis: "BOOKING",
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
    <label className="venues-field">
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
    <label className="venues-field">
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
    <label className="venues-field">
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

export function ListingResources({
  draft,
  update,
}: {
  readonly draft: VenueListingInput;
  readonly update: ListingChange;
}) {
  const { t } = useVenuesText();
  const resources = draft.resources;
  function change(index: number, patch: Partial<VenueResource>) {
    update({
      resources: resources.map((resource, position) =>
        index === position ? { ...resource, ...patch } : resource,
      ),
    });
  }
  function remove(id: string) {
    update({
      resources: resources.filter((item) => item.id !== id),
      options: draft.options.filter((item) => item.resourceId !== id),
      schedules: draft.schedules.filter((item) => item.resourceId !== id),
    });
  }
  return (
    <div className="venues-editor">
      {resources.map((resource, index) => (
        <fieldset key={resource.id}>
          <legend>
            {t("resource")} {index + 1}
          </legend>
          <label className="venues-field">
            {t("name")}
            <input
              value={resource.name}
              required
              maxLength={160}
              onChange={(event) => change(index, { name: event.currentTarget.value })}
            />
          </label>
          <NumberField
            label={t("capacity")}
            value={resource.capacity}
            min={1}
            max={500}
            onChange={(capacity) => change(index, { capacity })}
          />
          <label className="venues-check">
            <input
              type="checkbox"
              checked={resource.exclusive}
              onChange={(event) => change(index, { exclusive: event.currentTarget.checked })}
            />
            {t("exclusive")}
          </label>
          {resources.length > 1 ? (
            <button
              type="button"
              className="hooma-outline-control"
              onClick={() => remove(resource.id)}
            >
              {t("remove")}
            </button>
          ) : null}
        </fieldset>
      ))}
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        disabled={resources.length >= 24}
        onClick={() => {
          const resource = newResource(draft.kind);
          update({
            resources: [...resources, resource],
            schedules: [...draft.schedules, newSchedule(resource.id)],
          });
        }}
      >
        {t("addResource")}
      </button>
    </div>
  );
}

export function ListingPrices({
  draft,
  activity,
  update,
}: {
  readonly draft: VenueListingInput;
  readonly activity?: VenueActivityDefinition | undefined;
  readonly update: ListingChange;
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
  return (
    <div className="venues-editor">
      <label className="venues-field">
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
            <label className="venues-field">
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
            <label className="venues-field">
              {t("unit")}
              <select
                required
                value={choices.some((choice) => choice === unit) ? unit : ""}
                onChange={(event) => {
                  const selected = choices.find((choice) => choice === event.currentTarget.value);
                  if (selected)
                    change(index, { ...saleSettings(selected), includedVisits: undefined });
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
            {unit === "MULTI_DAY" ? (
              <NumberField
                label={t("days")}
                value={option.durationMinutes / 1440}
                min={1}
                max={7}
                onChange={(days) => change(index, { durationMinutes: days * 1440 })}
              />
            ) : unit === "CUSTOM_SLOT" || !unit ? (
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
                max={365}
                onChange={(includedVisits) => change(index, { includedVisits })}
              />
            ) : null}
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
            <CashField
              currency={draft.currency}
              value={option.priceMinor}
              onChange={(priceMinor) => change(index, { priceMinor })}
            />
            <label className="venues-field">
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
                className="hooma-outline-control"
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
        className="hooma-outline-control hooma-action"
        disabled={!resource || draft.options.length >= 48}
        onClick={() => {
          if (resource)
            update({ options: [...draft.options, newOption(draft.kind, resource, allowed[0])] });
        }}
      >
        {t("addOffer")}
      </button>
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
              className="hooma-outline-control"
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
          <label className="venues-field">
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
          <label className="venues-field">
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
          <button
            type="button"
            className="hooma-outline-control"
            onClick={() => update({ extras: draft.extras.filter(({ id }) => id !== extra.id) })}
          >
            {t("remove")}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="hooma-outline-control hooma-action"
        disabled={draft.extras.length >= 30}
        onClick={() => add()}
      >
        {t("addExtra")}
      </button>
      <label className="venues-field">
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
