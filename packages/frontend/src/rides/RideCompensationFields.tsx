import type {
  RideCompensationBasis,
  RideOfferCompensationTerms,
  RideRequestCompensationTerms,
} from "@hooma/contracts/rides";
import type { CashCurrency } from "./ride-money";
import {
  SUPPORTED_CASH_CURRENCIES,
  amountToMinorUnits,
  minorUnitsToAmountInput,
} from "./ride-money";

export type RideCompensationFormState = {
  readonly type: "FREE" | "CASH";
  readonly amount: string;
  readonly currency: CashCurrency;
  readonly basis: RideCompensationBasis;
  /**
   * Form-only: the Split Gas preset (CASH, TOTAL, entered amount). It is never serialized and
   * never read back from stored terms, so a saved CASH/TOTAL offer reopens as Cash offer.
   */
  readonly split?: boolean | undefined;
};

export const defaultRideCompensationState: RideCompensationFormState = {
  type: "FREE",
  amount: "",
  currency: "TND",
  basis: "PER_SEAT",
};

export function compensationFormStateFromTerms(
  terms: RideOfferCompensationTerms | RideRequestCompensationTerms,
): RideCompensationFormState {
  if (terms.type === "FREE") return defaultRideCompensationState;
  return {
    type: "CASH",
    amount: minorUnitsToAmountInput(terms.amountMinor, terms.currency),
    currency: terms.currency,
    basis: "basis" in terms ? terms.basis : "PER_SEAT",
  };
}

export function buildRideOfferCompensationTerms(
  state: RideCompensationFormState,
): RideOfferCompensationTerms {
  if (state.type === "FREE") return { type: "FREE" };
  return {
    type: "CASH",
    amountMinor: amountToMinorUnits(state.amount, state.currency),
    currency: state.currency,
    basis: state.basis,
  };
}

export function buildRideRequestCompensationTerms(
  state: RideCompensationFormState,
): RideRequestCompensationTerms {
  if (state.type === "FREE") return { type: "FREE" };
  return {
    type: "CASH",
    amountMinor: amountToMinorUnits(state.amount, state.currency),
    currency: state.currency,
  };
}

type RideCompensationFieldsProps = {
  readonly mode: "offer" | "request";
  readonly value: RideCompensationFormState;
  readonly onChange: (value: RideCompensationFormState) => void;
  /** Share a Seat only: offers the Split Gas preset beside Free and Cash. */
  readonly splitTotal?: boolean;
};

export function RideCompensationFields({
  mode,
  value,
  onChange,
  splitTotal = false,
}: RideCompensationFieldsProps) {
  const offersSplit = mode === "offer" && splitTotal;
  const splitSelected = offersSplit && value.split === true;
  const cashSelected = value.type === "CASH" && !splitSelected;
  const freeLabel = offersSplit ? "Free" : mode === "offer" ? "Free ride" : "No cash offer";
  const cashLabel = offersSplit ? "Cash Offer" : mode === "offer" ? "Charge cash" : "Offer cash";

  function selectFree() {
    onChange({ ...value, type: "FREE", amount: "", split: false });
  }

  function selectSplit() {
    // Already the active preset: nothing changes, so an entered total is kept.
    if (splitSelected) return;
    // A genuine switch clears the amount, so a per-seat quote never becomes a whole-ride total.
    // The currency stays; the amount must be entered again before a write is accepted.
    onChange({ ...value, type: "CASH", basis: "TOTAL", amount: "", split: true });
  }

  function selectCash() {
    onChange({ ...value, type: "CASH", split: false });
  }

  return (
    <section className="ride-group ride-compensation-fields" aria-labelledby="ride-terms-title">
      <div className="ride-group__header">
        <p className="eyebrow" id="ride-terms-title">
          {mode === "offer" ? "RIDE TERMS" : "RIDE BUDGET"}
        </p>
        <p>
          {mode === "offer"
            ? "Choose how riders should read your seat offer."
            : "Choose whether your request includes a cash offer."}
        </p>
      </div>
      <div
        className="play-options play-options--switch"
        role="group"
        aria-label={mode === "offer" ? "Ride terms" : "Ride budget"}
      >
        <button
          aria-pressed={value.type === "FREE"}
          className="play-option"
          type="button"
          onClick={selectFree}
        >
          {freeLabel}
        </button>
        {offersSplit ? (
          <button
            aria-pressed={splitSelected}
            className="play-option"
            type="button"
            onClick={selectSplit}
          >
            Split Gas
          </button>
        ) : null}
        <button
          aria-pressed={cashSelected}
          className="play-option"
          type="button"
          onClick={selectCash}
        >
          {cashLabel}
        </button>
      </div>
      {value.type === "CASH" ? (
        <div className="ride-form__grid ride-compensation-fields__cash">
          <label className="play-field">
            <span>Amount</span>
            <input
              className="play-input"
              inputMode="decimal"
              pattern="[0-9]+(\.[0-9]+)?"
              placeholder="10.500"
              required
              value={value.amount}
              onChange={(event) => onChange({ ...value, amount: event.target.value })}
            />
          </label>
          <label className="play-field">
            <span>Currency</span>
            <select
              className="play-input"
              required
              value={value.currency}
              onChange={(event) =>
                onChange({ ...value, currency: event.target.value as CashCurrency })
              }
            >
              {SUPPORTED_CASH_CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </label>
          {mode === "offer" && !splitSelected ? (
            <label className="play-field">
              <span>Charge</span>
              <select
                className="play-input"
                required
                value={value.basis}
                onChange={(event) =>
                  onChange({ ...value, basis: event.target.value as RideCompensationBasis })
                }
              >
                <option value="PER_SEAT">Per seat</option>
                <option value="TOTAL">Total ride</option>
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
