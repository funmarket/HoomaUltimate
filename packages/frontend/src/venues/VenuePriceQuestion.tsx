import { useVenuesText } from "./use-venues-text";
export function VenuePriceQuestion({
  currency,
  value,
  onChange,
  editing = false,
}: {
  currency: string;
  value: number;
  onChange: (value: number) => void;
  editing?: boolean;
}) {
  const { t } = useVenuesText();
  const digits = currency
    ? (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2)
    : 2;
  const scale = 10 ** digits;
  return (
    <label className="venue-prototype-field">
      <span>{currency}</span>
      <input
        aria-label={t("price")}
        type="number"
        inputMode="decimal"
        required
        min={0}
        max={10_000_000 / scale}
        step={1 / scale}
        defaultValue={value === 0 && !editing ? "" : value / scale}
        key={currency}
        onChange={(e) => {
          if (Number.isFinite(e.currentTarget.valueAsNumber))
            onChange(Math.round(e.currentTarget.valueAsNumber * scale));
        }}
      />
    </label>
  );
}
