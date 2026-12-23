import {
  currencyMinorUnitExponent,
  supportedCashCurrencies,
  type CashCurrency,
} from "@hooma/contracts/money";
import { useHoomaTranslation } from "@hooma/ui";
import { useState } from "react";
import { PlayChoices } from "./PlayChoices";

/** Free or paid pitch; the amount and currency appear only when paid. */
export function PlayCostField({
  replay,
}: {
  readonly replay?:
    | {
        readonly kind: string;
        readonly amountMinor?: number | null | undefined;
        readonly currency?: CashCurrency | null | undefined;
      }
    | null
    | undefined;
}) {
  const { t } = useHoomaTranslation("play");
  const [cost, setCost] = useState(replay?.kind === "PAID" ? "paid" : "free");
  const currency = replay?.currency ?? "TND";
  return (
    <PlayChoices
      legend={t("pitchContribution")}
      layout="switch"
      name="pitchCost"
      value={cost}
      onChange={setCost}
      options={[
        { value: "free", label: t("pitchContributionFree") },
        { value: "paid", label: t("pitchContributionPaid") },
      ]}
    >
      {cost === "paid" ? (
        <div className="play-cost">
          <input
            className="play-input"
            name="pitchAmount"
            aria-label={t("pitchContributionAmount")}
            placeholder={t("pitchContributionAmount")}
            inputMode="decimal"
            maxLength={14}
            defaultValue={
              replay?.amountMinor != null
                ? String(replay.amountMinor / 10 ** currencyMinorUnitExponent[currency])
                : undefined
            }
          />
          <PlayChoices
            legend={t("pitchContributionCurrency")}
            hideLegend
            layout="joined"
            name="pitchCurrency"
            defaultValue={currency}
            options={supportedCashCurrencies.map((value) => ({ value, label: value }))}
          />
        </div>
      ) : null}
    </PlayChoices>
  );
}
