import { useEffect, useMemo, useState, type FormEvent } from "react";
import type {
  PitchRateRule,
  PitchRentalCurrency,
  PitchResourcePricingSummary,
} from "@hooma/contracts/pitch";
import { SUPPORTED_CASH_CURRENCIES } from "@hooma/contracts/money";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { minuteLabel, minuteValue } from "./pitch-clock";
import {
  formatPitchHourlyRate,
  pitchRateFromMinor,
  pitchRateInputStep,
  pitchRateToMinor,
} from "./pricing";

type Props = {
  readonly placeId: string;
  readonly resourceId: string;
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
  startTime: string;
  endTime: string;
  price: string;
};

function amountFromMinor(amountMinor: number | null, currency: PitchRentalCurrency | null): string {
  if (amountMinor === null || currency === null) return "";
  return String(pitchRateFromMinor(amountMinor, currency));
}

function slotPriceEstimate(rate: string, currency: PitchRentalCurrency, duration: number) {
  const amount = Number(rate);
  if (rate.trim() === "" || !Number.isFinite(amount) || amount < 0) return null;
  const rateMinor = pitchRateToMinor(amount, currency);
  if (rateMinor < 0 || !Number.isSafeInteger(rateMinor * duration)) return null;
  // Preview a slot at one rate; the quote still calculates minute-by-minute across rate changes.
  return `${formatPitchHourlyRate(Math.round((rateMinor * duration) / 60), currency)} ${currency}`;
}

export function PitchResourcePricingEditor({
  placeId,
  resourceId,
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api
      .getResourcePricing(placeId, resourceId)
      .then((loaded) => {
        if (!active) return;
        setPricing(loaded);
        setCurrency(loaded.currency ?? "TND");
        setBaseAmount(amountFromMinor(loaded.baseRateMinor, loaded.currency));
        setRules(
          loaded.rules.map(({ weekday, priceMinor, startMinute, endMinute }) => ({
            weekday,
            startTime: minuteLabel(startMinute),
            endTime: minuteLabel(endMinute),
            price: String(pitchRateFromMinor(priceMinor, loaded.currency ?? "TND")),
          })),
        );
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
    if (readOnly) return;
    setSaving(true);
    setError("");
    try {
      const configured = baseAmount.trim() !== "";
      if (configured && (!Number.isFinite(Number(baseAmount)) || Number(baseAmount) < 0)) {
        throw new Error("Enter a valid nonnegative hourly rate.");
      }
      const rateRules = rules.map((rule) => {
        if (!Number.isFinite(Number(rule.price)) || Number(rule.price) < 0) {
          throw new Error("Enter a valid nonnegative peak rate.");
        }
        const startMinute = minuteValue(rule.startTime, false);
        const endMinute = minuteValue(rule.endTime, true);
        if (startMinute === null || endMinute === null || endMinute <= startMinute) {
          throw new Error("Enter a valid time window; an end time of 24:00 is allowed.");
        }
        return {
          weekday: rule.weekday,
          startMinute,
          endMinute,
          priceMinor: pitchRateToMinor(Number(rule.price), currency),
        };
      });
      const updated = await api.updateResourcePricing(placeId, resourceId, {
        baseRateMinor: configured ? pitchRateToMinor(Number(baseAmount), currency) : null,
        currency: configured ? currency : null,
        rules: rateRules,
      });
      setPricing(updated);
      setBaseAmount(amountFromMinor(updated.baseRateMinor, updated.currency));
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
    <form className="pitch-rate-form" onSubmit={(event) => void save(event)}>
      <h4>Hourly and peak rates</h4>
      {readOnly ? <p className="muted">Rates are view only.</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="pitch-rate-form__base">
        <label>
          Base hourly rate
          <input
            type="number"
            min="0"
            step={pitchRateInputStep(currency)}
            value={baseAmount}
            disabled={readOnly}
            onChange={(event) => setBaseAmount(event.target.value)}
          />
        </label>
        <label>
          Currency
          <select
            value={currency}
            disabled={readOnly}
            onChange={(event) => setCurrency(event.target.value as PitchRentalCurrency)}
          >
            {SUPPORTED_CASH_CURRENCIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted">
        Estimated base price per {slotDurationMinutes}-minute slot:{" "}
        {baseEstimate ?? "Not configured"}. The final price uses the rate that applies to each
        minute of the booking.
      </p>
      <div className="pitch-rate-form__rules">
        <h5>Peak-hour rules</h5>
        {rules.map((rule, index) => (
          <div className="pitch-rate-form__rule" key={`${resourceId}-rate-${index}`}>
            <label>
              Day
              <select
                value={rule.weekday}
                disabled={readOnly}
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
                disabled={readOnly}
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
                disabled={readOnly}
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
              Rate
              <input
                type="number"
                min="0"
                step={pitchRateInputStep(currency)}
                value={rule.price}
                disabled={readOnly}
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
            disabled={rules.length >= 28}
            onClick={() =>
              setRules((rows) => [
                ...rows,
                {
                  weekday: "MONDAY",
                  startTime: "17:00",
                  endTime: "22:00",
                  price: baseAmount,
                },
              ])
            }
          >
            Add peak window
          </button>
        ) : null}
      </div>
      {!readOnly ? (
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save rates"}
        </button>
      ) : null}
    </form>
  );
}
