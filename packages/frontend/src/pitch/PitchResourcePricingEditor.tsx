import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  pitchResourcePricingUpdateSchema,
  type PitchRateRule,
  type PitchRentalCurrency,
  type PitchResourcePricingSummary,
} from "@hooma/contracts/pitch";
import { currencyMinorUnitExponent, SUPPORTED_CASH_CURRENCIES } from "@hooma/contracts/money";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { minuteLabel, minuteValue } from "./pitch-clock";
import { formatPitchHourlyRate, pitchRateFromMinor } from "./pricing";

type Props = {
  readonly placeId: string;
  readonly resourceId: string;
  readonly name: string;
  readonly slotDurationMinutes: number;
  readonly readOnly: boolean;
  readonly onSaved: () => Promise<void>;
};

const WEEKDAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

type RateDraft = Omit<PitchRateRule, "priceMinor" | "startMinute" | "endMinute"> & {
  saved?: boolean;
  startTime: string;
  endTime: string;
  price: string;
};

function amountFromMinor(amountMinor: number | null, currency: PitchRentalCurrency | null): string {
  if (amountMinor === null || currency === null) return "";
  return String(pitchRateFromMinor(amountMinor, currency));
}

function enteredRateMinor(rate: string, currency: PitchRentalCurrency, label: string): number {
  const amount = rate.trim();
  if (!amount) throw new Error(`Enter a ${label}.`);
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(amount);
  if (!match) throw new Error(`Enter a valid nonnegative ${label}.`);
  const fractional = match[2] ?? "";
  const exponent = currencyMinorUnitExponent[currency];
  if (fractional.length > exponent) {
    throw new Error(`Enter at most ${exponent} decimal places for ${currency}.`);
  }
  const minor = Number(`${match[1]}${fractional.padEnd(exponent, "0")}`);
  if (!Number.isSafeInteger(minor)) throw new Error(`The ${label} is too large.`);
  return minor;
}

function slotPriceEstimate(rate: string, currency: PitchRentalCurrency, duration: number) {
  try {
    const rateMinor = enteredRateMinor(rate, currency, "hourly rate");
    if (!Number.isSafeInteger(rateMinor * duration)) return null;
    // Preview a slot at one rate; the quote still applies the rate for each part of the slot.
    return `${formatPitchHourlyRate(Math.round((rateMinor * duration) / 60), currency)} ${currency}`;
  } catch {
    return null;
  }
}

function toRuleDrafts(pricing: PitchResourcePricingSummary): RateDraft[] {
  return pricing.rules.map(({ weekday, priceMinor, startMinute, endMinute }) => ({
    saved: true,
    weekday,
    startTime: minuteLabel(startMinute),
    endTime: minuteLabel(endMinute),
    price: amountFromMinor(priceMinor, pricing.currency),
  }));
}

export function PitchResourcePricingEditor({
  placeId,
  resourceId,
  name,
  slotDurationMinutes,
  readOnly,
  onSaved,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [pricing, setPricing] = useState<PitchResourcePricingSummary | null>(null);
  const [baseAmount, setBaseAmount] = useState("");
  const [currency, setCurrency] = useState<PitchRentalCurrency>("TND");
  const [rules, setRules] = useState<RateDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSaved(false);
    void api
      .getResourcePricing(placeId, resourceId)
      .then((loaded) => {
        if (!active) return;
        setPricing(loaded);
        setCurrency(loaded.currency ?? "TND");
        setBaseAmount(amountFromMinor(loaded.baseRateMinor, loaded.currency));
        setRules(toRuleDrafts(loaded));
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load field rates"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, placeId, protectedError, resourceId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || saving) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const baseRateMinor = enteredRateMinor(baseAmount, currency, "standard hourly rate");
      // A blank new window is optional. Clearing a saved rate requires removing its window.
      const rateRules = rules
        .filter((rule) => rule.saved || rule.price.trim() !== "")
        .map((rule) => {
          const priceMinor = enteredRateMinor(rule.price, currency, "peak hourly rate");
          const startMinute = minuteValue(rule.startTime, false);
          const endMinute = minuteValue(rule.endTime, true);
          if (startMinute === null || endMinute === null || endMinute <= startMinute) {
            throw new Error("Enter a valid time window; an end time of 24:00 is allowed.");
          }
          return {
            weekday: rule.weekday,
            startMinute,
            endMinute,
            priceMinor,
          };
        });
      const input = pitchResourcePricingUpdateSchema.safeParse({
        baseRateMinor,
        currency,
        rules: rateRules,
      });
      if (!input.success) throw new Error(input.error.issues[0]?.message ?? "Invalid field rates.");
      const updated = await api.updateResourcePricing(placeId, resourceId, input.data);
      setPricing(updated);
      setCurrency(updated.currency ?? "TND");
      setBaseAmount(amountFromMinor(updated.baseRateMinor, updated.currency));
      setRules(toRuleDrafts(updated));
      setSaved(true);
      await onSaved();
    } catch (reason) {
      setError(protectedError(reason, "Unable to save field rates"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="status">Loading field rates…</p>;
  if (!pricing)
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : null;

  const baseEstimate = slotPriceEstimate(baseAmount, currency, slotDurationMinutes);
  return (
    <form
      className="pitch-rate-form"
      onSubmit={(event) => void save(event)}
      onChange={() => setSaved(false)}
    >
      <h4>Field pricing · {name}</h4>
      {readOnly ? <p className="muted">Rates are view only.</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="success" role="status">
          Field pricing saved.
        </p>
      ) : null}
      <div className="pitch-rate-form__base">
        <label>
          Currency
          <select
            value={currency}
            disabled={readOnly || saving}
            onChange={(event) => setCurrency(event.target.value as PitchRentalCurrency)}
          >
            {SUPPORTED_CASH_CURRENCIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Standard hourly rate
          <input
            type="text"
            inputMode="decimal"
            value={baseAmount}
            disabled={readOnly || saving}
            onChange={(event) => setBaseAmount(event.target.value)}
          />
        </label>
      </div>
      <p className="muted">
        Estimated standard price per {slotDurationMinutes}-minute slot:{" "}
        {baseEstimate ?? "Not configured"}. The confirmed price includes any applicable peak rates.
      </p>
      <details className="pitch-rate-form__advanced">
        <summary>Advanced pricing</summary>
        <div className="pitch-rate-form__rules">
          <h5>Peak-hour rules</h5>
          {!readOnly ? (
            <p className="muted">
              A new window needs a rate to apply. Enter 0 for an intentionally free peak period.
            </p>
          ) : null}
          {rules.map((rule, index) => (
            <div className="pitch-rate-form__rule" key={`${resourceId}-rate-${index}`}>
              <label>
                Day
                <select
                  value={rule.weekday}
                  disabled={readOnly || saving}
                  onChange={(event) =>
                    setRules((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index
                          ? { ...row, weekday: event.target.value as RateDraft["weekday"] }
                          : row,
                      ),
                    )
                  }
                >
                  {WEEKDAYS.map((day) => (
                    <option key={day} value={day}>
                      {day[0] + day.slice(1).toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="17:00"
                  value={rule.startTime}
                  disabled={readOnly || saving}
                  onChange={(event) =>
                    setRules((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, startTime: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                To
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="22:00 or 24:00"
                  value={rule.endTime}
                  disabled={readOnly || saving}
                  onChange={(event) =>
                    setRules((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, endTime: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Peak hourly rate
                <input
                  type="text"
                  inputMode="decimal"
                  value={rule.price}
                  disabled={readOnly || saving}
                  onChange={(event) =>
                    setRules((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, price: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <p className="muted">
                Estimate if the full slot uses this peak rate:{" "}
                {slotPriceEstimate(rule.price, currency, slotDurationMinutes) ?? "Not configured"}.
              </p>
              {!readOnly ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    setRules((rows) => rows.filter((_row, rowIndex) => rowIndex !== index))
                  }
                >
                  Remove
                </button>
              ) : null}
            </div>
          ))}
          {!readOnly ? (
            <button
              type="button"
              disabled={saving || rules.length >= 28}
              onClick={() =>
                setRules((rows) => [
                  ...rows,
                  {
                    weekday: "MONDAY",
                    startTime: "17:00",
                    endTime: "22:00",
                    price: "",
                  },
                ])
              }
            >
              Add peak window
            </button>
          ) : null}
        </div>
      </details>
      {!readOnly ? (
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save rates"}
        </button>
      ) : null}
    </form>
  );
}
