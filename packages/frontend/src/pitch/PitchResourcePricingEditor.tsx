import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  pitchResourcePricingUpdateSchema,
  type PitchRateRule,
  type PitchRentalCurrency,
  type PitchResourcePricingSummary,
} from "@hooma/contracts/pitch";
import { currencyMinorUnitExponent, SUPPORTED_CASH_CURRENCIES } from "@hooma/contracts/money";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createPitchApi } from "./api";
import { minuteLabel, minuteValue } from "./pitch-clock";
import { PitchSlotDurationControl } from "./PitchSlotDurationControl";
import { formatPitchHourlyRate, pitchRateFromMinor } from "./pricing";

type Props = {
  readonly placeId: string;
  readonly resourceId: string;
  readonly name: string;
  readonly slotDurationMinutes: number;
  readonly readOnly: boolean;
  readonly onSaved: () => void | Promise<void>;
  readonly onSavingChange?: (saving: boolean) => void;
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
  onSavingChange,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [pricing, setPricing] = useState<PitchResourcePricingSummary | null>(null);
  const [baseAmount, setBaseAmount] = useState("");
  const [draftDuration, setDraftDuration] = useState<number | null>(null);
  const [currency, setCurrency] = useState<PitchRentalCurrency>("TND");
  const [rules, setRules] = useState<RateDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSaved(false);
    setDraftDuration(null);
    setNeedsReview(false);
    setReviewed(false);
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

  const savedDuration = pricing?.slotDurationMinutes ?? slotDurationMinutes;
  const duration = draftDuration ?? savedDuration;
  const dirty = Boolean(
    pricing &&
    (duration !== savedDuration ||
      currency !== (pricing.currency ?? "TND") ||
      baseAmount !== amountFromMinor(pricing.baseRateMinor, pricing.currency) ||
      JSON.stringify(rules) !== JSON.stringify(toRuleDrafts(pricing))),
  );
  async function reviewCurrentRates() {
    if (saving || !needsReview) return;
    setSaving(true);
    onSavingChange?.(true);
    try {
      // Refresh only the saved baseline. The deliberate next save still uses the owner's draft.
      setPricing(await api.getResourcePricing(placeId, resourceId));
      setNeedsReview(false);
      setReviewed(true);
      setError("");
    } catch (reason) {
      setError(protectedError(reason, "Unable to load the current saved rates"));
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || saving || needsReview || !pricing) return;
    setSaving(true);
    onSavingChange?.(true);
    let ratesSaved = false;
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
        expectedRevision: pricing.revision,
        ...(duration !== savedDuration ? { slotDurationMinutes: duration } : {}),
      });
      if (!input.success) throw new Error(input.error.issues[0]?.message ?? "Invalid field rates.");
      const updated = await api.updateResourcePricing(placeId, resourceId, input.data);
      ratesSaved = true;
      setPricing(updated);
      setDraftDuration(null);
      setCurrency(updated.currency ?? "TND");
      setBaseAmount(amountFromMinor(updated.baseRateMinor, updated.currency));
      setRules(toRuleDrafts(updated));
      setSaved(true);
      setReviewed(false);
      await onSaved();
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.code === "PITCH_CONFIGURATION_CHANGED") {
        setNeedsReview(true);
        setReviewed(false);
      }
      const message = protectedError(
        reason,
        ratesSaved ? "Unable to refresh pricing" : "Unable to save field rates",
      );
      setError(ratesSaved ? `Changes saved, but the view could not refresh. ${message}` : message);
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  if (loading) return <p className="status">Loading field rates…</p>;
  if (!pricing)
    return error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : null;

  const baseEstimate = slotPriceEstimate(baseAmount, currency, duration);
  return (
    <form className="pitch-rate-form pitch-owner-pricing" onSubmit={(event) => void save(event)}>
      {readOnly ? <p className="muted">Rates are view only.</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {needsReview ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={saving}
          onClick={() => void reviewCurrentRates()}
        >
          Review current saved rates
        </button>
      ) : null}
      {reviewed ? (
        <details open>
          <summary>Current saved pricing</summary>
          <p>
            {savedDuration} minutes ·{" "}
            {pricing.baseRateMinor === null || !pricing.currency
              ? "No standard rate"
              : `${amountFromMinor(pricing.baseRateMinor, pricing.currency)} ${pricing.currency} / hour`}
          </p>
          {pricing.rules.map((rule) => (
            <p key={rule.id}>
              {rule.weekday} · {minuteLabel(rule.startMinute)}–{minuteLabel(rule.endMinute)} ·{" "}
              {amountFromMinor(rule.priceMinor, pricing.currency)} {pricing.currency} / hour
            </p>
          ))}
          <p>Your draft is unchanged. Review it before saving.</p>
        </details>
      ) : null}
      {saved && !dirty && !error ? (
        <p className="success" role="status">
          Field pricing saved.
        </p>
      ) : null}
      <section
        className="pitch-owner-pricing__standard"
        aria-label={`Standard rental price for ${name}`}
      >
        <h4>Standard rental price</h4>
        <div className="pitch-owner-pricing__rate">
          <label>
            Hourly rate ({currency})
            <input
              aria-label="Standard hourly rate"
              type="text"
              inputMode="decimal"
              value={baseAmount}
              disabled={readOnly || saving}
              onChange={(event) => {
                setSaved(false);
                setBaseAmount(event.target.value);
              }}
            />
          </label>
          <label>
            Currency
            <select
              value={currency}
              disabled={readOnly || saving}
              onChange={(event) => {
                setSaved(false);
                setCurrency(event.target.value as PitchRentalCurrency);
              }}
            >
              {SUPPORTED_CASH_CURRENCIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <PitchSlotDurationControl
          value={duration}
          disabled={readOnly || saving}
          onChange={(value) => {
            setSaved(false);
            setDraftDuration(value === slotDurationMinutes ? null : value);
          }}
        />
        <div className="pitch-owner-pricing__estimate" aria-live="polite" aria-atomic="true">
          <p>Estimated total per slot</p>
          {baseEstimate ? <strong>{baseEstimate}</strong> : <span>Not configured</span>}
          <small>The server confirms the final price, including any peak rates.</small>
        </div>
        {!readOnly ? (
          <div className="pitch-owner-pricing__actions">
            <button
              type="submit"
              className="hooma-outline-control hooma-action hooma-outline-control--primary"
              disabled={saving || needsReview}
            >
              {saving ? "Saving…" : "Save rates"}
            </button>
          </div>
        ) : null}
      </section>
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
                {slotPriceEstimate(rule.price, currency, duration) ?? "Not configured"}.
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
    </form>
  );
}
