import { currencyMinorUnitExponent, isCashCurrency, supportedCashCurrencies } from "@hooma/contracts/money";
import {
  VENUE_SALE_UNITS,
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
import { venuePayments, venueWeekdays } from "./venue-catalogue";
import { useVenuesText, type VenuesText } from "./use-venues-text";

type SaleUnit = keyof typeof VENUE_SALE_UNITS;
const saleDefaults: Record<VenueKind, SaleUnit> = { RENTAL: "SLOT_60M", GYM: "MONTHLY_30_DAYS", CLASS: "SLOT_60M" };
const longUnits: Partial<Record<SaleUnit, { unit: VenueOption["unit"]; days: number }>> = {
  DAY_PASS: { unit: "DAY_PASS", days: 1 },
  MULTI_ENTRY_PACK: { unit: "VISIT_PACK", days: 30 },
  MONTHLY_30_DAYS: { unit: "MEMBERSHIP", days: 30 },
  QUARTERLY: { unit: "MEMBERSHIP", days: 90 },
  ANNUAL: { unit: "MEMBERSHIP", days: 365 },
  PER_NIGHT: { unit: "NIGHT", days: 1 },
  MULTI_DAY: { unit: "CAMP", days: 1 },
};

export function saleSettings(key: SaleUnit): Pick<VenueOption, "unit" | "durationMinutes" | "catalogueUnit"> {
  const long = longUnits[key];
  return {
    catalogueUnit: key,
    unit: long?.unit ?? "SESSION",
    durationMinutes: long ? long.days * 1440 : VENUE_SALE_UNITS[key].minutes ?? 60,
  };
}

export function newResource(kind: VenueKind): VenueResource {
  return { id: crypto.randomUUID(), name: "", capacity: 1, exclusive: kind === "RENTAL" };
}

export function newOption(kind: VenueKind, resource: VenueResource, suggested?: string): VenueOption {
  return {
    id: crypto.randomUUID(), resourceId: resource.id, name: "", ...saleSettings(suggested && suggested in VENUE_SALE_UNITS ? suggested as SaleUnit : saleDefaults[kind]),
    maxUnits: 1, minQuantity: 1, maxQuantity: resource.capacity, priceMinor: 0, rateBasis: "BOOKING",
  };
}

export function newSchedule(resourceId: string): VenueSchedule {
  return { resourceId, weekday: 0, startMinute: 540, endMinute: 1020 };
}

function numeric(event: ChangeEvent<HTMLInputElement>) {
  const value = event.currentTarget.valueAsNumber;
  return Number.isFinite(value) ? value : 0;
}

function NumberField({
  label, value, min, max, onChange, required = true,
}: {
  readonly label: string;
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly required?: boolean;
}) {
  return (
    <label className="venues-field">{label}
      <input type="number" min={min} max={max} required={required} value={value || ""} onChange={(event) => onChange(numeric(event))} />
    </label>
  );
}

function CashField({
  currency, value, onChange,
}: {
  readonly currency: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  const { t } = useVenuesText();
  const exponent = isCashCurrency(currency) ? currencyMinorUnitExponent[currency] : 2;
  const scale = 10 ** exponent;
  return (
    <label className="venues-field">{t("price")} {currency}
      <input type="number" min={0} max={10_000_000 / scale} step={1 / scale} inputMode="decimal" required
        key={currency} defaultValue={value / scale}
        onChange={(event) => onChange(Math.round(numeric(event) * scale))} />
    </label>
  );
}

function ResourceSelect({
  resources, selected, onChange, t,
}: {
  readonly resources: VenueResource[];
  readonly selected: string;
  readonly onChange: (id: string) => void;
  readonly t: VenuesText;
}) {
  return (
    <label className="venues-field">{t("resource")}
      <select required value={selected} onChange={(event) => onChange(event.currentTarget.value)}>
        <option value="">{t("choose")}</option>
        {resources.map((resource, index) => (
          <option key={resource.id} value={resource.id}>{resource.name || `${t("resource")} ${index + 1}`}</option>
        ))}
      </select>
    </label>
  );
}

export function ListingResources({ draft, update }: { readonly draft: VenueListingInput; readonly update: ListingChange }) {
  const { t } = useVenuesText();
  const resources = draft.resources;
  function change(index: number, patch: Partial<VenueResource>) {
    update({ resources: resources.map((resource, position) => index === position ? { ...resource, ...patch } : resource) });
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
          <legend>{t("resource")} {index + 1}</legend>
          <label className="venues-field">{t("name")}
            <input value={resource.name} required maxLength={160} onChange={(event) => change(index, { name: event.currentTarget.value })} />
          </label>
          <NumberField label={t("capacity")} value={resource.capacity} min={1} max={500}
            onChange={(capacity) => change(index, { capacity })} />
          <label className="venues-check">
            <input type="checkbox" checked={resource.exclusive} onChange={(event) => change(index, { exclusive: event.currentTarget.checked })} />
            {t("exclusive")}
          </label>
          {resources.length > 1 ? <button type="button" className="hooma-outline-control" onClick={() => remove(resource.id)}>{t("remove")}</button> : null}
        </fieldset>
      ))}
      <button type="button" className="hooma-outline-control hooma-action" disabled={resources.length >= 24} onClick={() => {
        const resource = newResource(draft.kind);
        update({ resources: [...resources, resource], schedules: [...draft.schedules, newSchedule(resource.id)] });
      }}>{t("addResource")}</button>
    </div>
  );
}

function minuteLabel(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function ClockField({
  label, minute, onChange, end = false,
}: {
  readonly label: string;
  readonly minute: number;
  readonly onChange: (value: number) => void;
  readonly end?: boolean;
}) {
  return (
    <label className="venues-field">{label}
      <input required type="text" pattern={end ? "(?:[01][0-9]|2[0-3]):[0-5][0-9]|24:00" : "(?:[01][0-9]|2[0-3]):[0-5][0-9]"}
        placeholder="HH:MM" maxLength={5} defaultValue={minuteLabel(minute)} onChange={(event) => {
          const [hours, minutes] = event.currentTarget.value.split(":").map(Number);
          if (hours !== undefined && minutes !== undefined && event.currentTarget.validity.valid) onChange(hours * 60 + minutes);
        }} />
    </label>
  );
}

export function ListingSchedules({ draft, update }: { readonly draft: VenueListingInput; readonly update: ListingChange }) {
  const { t } = useVenuesText();
  const [resource] = draft.resources;
  function change(index: number, patch: Partial<VenueSchedule>) {
    update({ schedules: draft.schedules.map((schedule, position) => index === position ? { ...schedule, ...patch } : schedule) });
  }
  return (
    <div className="venues-editor">
      {draft.schedules.map((schedule, index) => (
        <fieldset key={index}>
          <legend>{t("opening")} {index + 1}</legend>
          <ResourceSelect resources={draft.resources} selected={schedule.resourceId} t={t} onChange={(resourceId) => change(index, { resourceId })} />
          <label className="venues-field">{t("weekday")}
            <select value={schedule.weekday} onChange={(event) => change(index, { weekday: Number(event.currentTarget.value) })}>
              {venueWeekdays.map((day, value) => <option key={day} value={value}>{t(day)}</option>)}
            </select>
          </label>
          <ClockField label={t("opens")} minute={schedule.startMinute} onChange={(startMinute) => change(index, { startMinute })} />
          <ClockField label={t("closes")} minute={schedule.endMinute} end onChange={(endMinute) => change(index, { endMinute })} />
          <NumberField label={t("cadence")} value={schedule.cadenceMinutes} min={1} max={1440} required={false}
            onChange={(minutes) => change(index, { cadenceMinutes: minutes || undefined })} />
          <label className="venues-field">{t("fromDate")}
            <input type="date" value={schedule.fromDate ?? ""} onChange={(event) => change(index, { fromDate: event.currentTarget.value || undefined })} />
          </label>
          <label className="venues-field">{t("throughDate")}
            <input type="date" value={schedule.throughDate ?? ""} onChange={(event) => change(index, { throughDate: event.currentTarget.value || undefined })} />
          </label>
          {draft.schedules.length > 1 ? <button type="button" className="hooma-outline-control" onClick={() =>
            update({ schedules: draft.schedules.filter((_, position) => position !== index) })}>{t("remove")}</button> : null}
        </fieldset>
      ))}
      <button type="button" className="hooma-outline-control hooma-action" disabled={!resource || draft.schedules.length >= 120}
        onClick={() => { if (resource) update({ schedules: [...draft.schedules, newSchedule(resource.id)] }); }}>
        {t("addHours")}
      </button>
      <fieldset>
        <legend>{t("closures")}</legend>
        {draft.blackoutDates.map((day, index) => (
          <div key={index} className="venues-row">
            <label className="venues-field">{t("date")}
              <input type="date" required value={day} onChange={(event) => update({
                blackoutDates: draft.blackoutDates.map((value, position) => position === index ? event.currentTarget.value : value),
              })} />
            </label>
            <button type="button" className="hooma-outline-control" onClick={() => update({
              blackoutDates: draft.blackoutDates.filter((_, position) => position !== index),
            })}>{t("remove")}</button>
          </div>
        ))}
        <button type="button" className="hooma-outline-control" disabled={draft.blackoutDates.length >= 120}
          onClick={() => update({ blackoutDates: [...draft.blackoutDates, ""] })}>{t("addClosure")}</button>
      </fieldset>
    </div>
  );
}

export function ListingPrices({
  draft, activity, update,
}: {
  readonly draft: VenueListingInput;
  readonly activity?: VenueActivityDefinition | undefined;
  readonly update: ListingChange;
}) {
  const { t, catalogue } = useVenuesText();
  const [resource] = draft.resources;
  const defaults: Record<VenueKind, SaleUnit[]> = {
    RENTAL: ["SLOT_60M", "SLOT_90M", "CUSTOM_SLOT"],
    GYM: ["DAY_PASS", "MULTI_ENTRY_PACK", "MONTHLY_30_DAYS", "QUARTERLY", "ANNUAL"],
    CLASS: ["SLOT_60M", "SLOT_90M", "MULTI_DAY", "MULTI_ENTRY_PACK", "CUSTOM_SLOT"],
  };
  const allowed = activity?.saleUnits ?? defaults[draft.kind];

  function change(index: number, patch: Partial<VenueOption>) {
    update({ options: draft.options.map((option, position) => index === position ? { ...option, ...patch } : option) });
  }
  return (
    <div className="venues-editor">
      <label className="venues-field">{t("currency")}
        <select required value={draft.currency} onChange={(event) => update({ currency: event.currentTarget.value })}>
          <option value="">{t("choose")}</option>
          {supportedCashCurrencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
        </select>
      </label>
      {draft.options.map((option, index) => {
        const unit = option.catalogueUnit ?? "";
        const choices = [...new Set([unit, ...allowed])].filter((value): value is SaleUnit => value in VENUE_SALE_UNITS);
        const capacity = draft.resources.find(({ id }) => id === option.resourceId)?.capacity ?? 500;
        return (
          <fieldset key={option.id}>
            <legend>{t("offer")} {index + 1}</legend>
            <label className="venues-field">{t("name")}
              <input required maxLength={160} value={option.name} onChange={(event) => change(index, { name: event.currentTarget.value })} />
            </label>
            <ResourceSelect resources={draft.resources} selected={option.resourceId} t={t} onChange={(resourceId) => change(index, { resourceId })} />
            <label className="venues-field">{t("unit")}
              <select value={unit} onChange={(event) => change(index, { ...saleSettings(event.currentTarget.value as SaleUnit), includedVisits: undefined })}>
                {!unit ? <option value="">{t(option.unit)}</option> : null}
                {choices.map((name) => <option key={name} value={name}>{catalogue(VENUE_SALE_UNITS[name].label)}</option>)}
              </select>
            </label>
            {unit === "MULTI_DAY" ? (
              <NumberField label={t("days")} value={option.durationMinutes / 1440} min={1} max={7}
                onChange={(days) => change(index, { durationMinutes: days * 1440 })} />
            ) : unit === "CUSTOM_SLOT" || !unit ? (
              <NumberField label={t("duration")} value={option.durationMinutes} min={1} max={10080}
                onChange={(durationMinutes) => change(index, { durationMinutes })} />
            ) : null}
            {option.unit === "VISIT_PACK" ? (
              <NumberField label={t("visits")} value={option.includedVisits} min={1} max={365}
                onChange={(includedVisits) => change(index, { includedVisits })} />
            ) : null}
            <NumberField label={t("maxUnits")} value={option.maxUnits} min={1} max={14}
              onChange={(maxUnits) => change(index, { maxUnits })} />
            <NumberField label={t("minGroup")} value={option.minQuantity} min={1} max={capacity}
              onChange={(minQuantity) => change(index, { minQuantity })} />
            <NumberField label={t("maxGroup")} value={option.maxQuantity} min={option.minQuantity} max={capacity}
              onChange={(maxQuantity) => change(index, { maxQuantity })} />
            <CashField currency={draft.currency} value={option.priceMinor} onChange={(priceMinor) => change(index, { priceMinor })} />
            <label className="venues-field">{t("priceBasis")}
              <select value={option.rateBasis} onChange={(event) => change(index, { rateBasis: event.currentTarget.value as VenueOption["rateBasis"] })}>
                <option value="BOOKING">{t("BOOKING")}</option><option value="PERSON">{t("PERSON")}</option>
              </select>
            </label>
            {draft.options.length > 1 ? <button type="button" className="hooma-outline-control" onClick={() =>
              update({ options: draft.options.filter((_, position) => position !== index) })}>{t("remove")}</button> : null}
          </fieldset>
        );
      })}
      <button type="button" className="hooma-outline-control hooma-action" disabled={!resource || draft.options.length >= 48}
        onClick={() => { if (resource) update({ options: [...draft.options, newOption(draft.kind, resource, allowed[0])] }); }}>{t("addOffer")}</button>
      <fieldset>
        <legend>{t("paymentMethods")}</legend>
        {venuePayments.map((method) => (
          <label className="venues-check" key={method}>
            <input type="checkbox" checked={draft.paymentMethods.includes(method)} onChange={(event) => update({
              paymentMethods: event.currentTarget.checked
                ? [...draft.paymentMethods, method]
                : draft.paymentMethods.filter((value) => value !== method),
            })} />
            {t(method)}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export function ListingExtras({
  draft, activity, update,
}: {
  readonly draft: VenueListingInput;
  readonly activity?: VenueActivityDefinition | undefined;
  readonly update: ListingChange;
}) {
  const { t, catalogue } = useVenuesText();
  function add(name = "") {
    update({ extras: [...draft.extras, { id: crypto.randomUUID(), name, priceMinor: 0, rateBasis: "BOOKING" }] });
  }
  function change(id: string, patch: Partial<VenueExtra>) {
    update({ extras: draft.extras.map((item) => item.id === id ? { ...item, ...patch } : item) });
  }
  return (
    <div className="venues-editor">
      {activity?.suggestedExtras.length ? (
        <div className="venues-row">
          {activity.suggestedExtras.map((name) => (
            <button key={name} type="button" className="hooma-outline-control"
              disabled={draft.extras.some((item) => item.name === name) || draft.extras.length >= 30}
              onClick={() => add(name)}>{catalogue(name)}</button>
          ))}
        </div>
      ) : null}
      {draft.extras.map((extra) => (
        <fieldset key={extra.id}>
          <legend>{t("extra")}</legend>
          <label className="venues-field">{t("name")}
            <input required maxLength={160} value={extra.name} onChange={(event) => change(extra.id, { name: event.currentTarget.value })} />
          </label>
          <CashField currency={draft.currency} value={extra.priceMinor} onChange={(priceMinor) => change(extra.id, { priceMinor })} />
          <label className="venues-field">{t("priceBasis")}
            <select value={extra.rateBasis} onChange={(event) => change(extra.id, { rateBasis: event.currentTarget.value as VenueExtra["rateBasis"] })}>
              {(["BOOKING", "PERSON", "UNIT"] as const).map((value) => <option key={value} value={value}>{t(value)}</option>)}
            </select>
          </label>
          <button type="button" className="hooma-outline-control" onClick={() => update({ extras: draft.extras.filter(({ id }) => id !== extra.id) })}>{t("remove")}</button>
        </fieldset>
      ))}
      <button type="button" className="hooma-outline-control hooma-action" disabled={draft.extras.length >= 30} onClick={() => add()}>{t("addExtra")}</button>
      <label className="venues-field">{t("instructions")}
        <textarea maxLength={2000} value={draft.instructions} rows={3}
          onChange={(event) => update({ instructions: event.currentTarget.value })} />
      </label>
    </div>
  );
}
