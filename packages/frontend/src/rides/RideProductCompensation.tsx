import type { RideProductDraft } from "./ride-product-draft";
import { RideCompensationFields } from "./RideCompensationFields";
import { SUPPORTED_CASH_CURRENCIES, type CashCurrency } from "./ride-money";

type DraftCompensation = RideProductDraft["compensation"];

export function RideProductCompensation({
  product,
  actor,
  value,
  onChange,
}: {
  readonly product: RideProductDraft["productId"];
  readonly actor: RideProductDraft["actor"];
  readonly value: DraftCompensation;
  readonly onChange: (value: DraftCompensation) => void;
}) {
  if (product !== "SPLIT_GAS") {
    return (
      <RideCompensationFields
        mode={actor === "OFFER" ? "offer" : "request"}
        value={{
          type: value.kind === "CASH" ? "CASH" : "FREE",
          amount: value.amount,
          basis: value.basis,
          currency: value.currency,
        }}
        onChange={({ type, ...terms }) => onChange({ ...terms, kind: type })}
      />
    );
  }

  return (
    <section className="ride-form-section">
      <div className="ride-form-section__header">
        <h2 className="eyebrow">Split Gas</h2>
        <p>Advertise a gas contribution per seat. HOOMA does not collect payments.</p>
      </div>
      <div className="ride-form__grid">
        <label className="ride-field">
          <span>Contribution per seat</span>
          <input
            inputMode="decimal"
            value={value.amount}
            onChange={(event) =>
              onChange({
                ...value,
                kind: "SPLIT_GAS",
                basis: "PER_SEAT",
                amount: event.target.value,
              })
            }
            required
          />
        </label>
        <label className="ride-field">
          <span>Currency</span>
          <select
            value={value.currency}
            onChange={(event) =>
              onChange({
                ...value,
                kind: "SPLIT_GAS",
                basis: "PER_SEAT",
                currency: event.target.value as CashCurrency,
              })
            }
          >
            {SUPPORTED_CASH_CURRENCIES.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
