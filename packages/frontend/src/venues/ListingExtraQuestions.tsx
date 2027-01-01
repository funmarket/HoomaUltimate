import type {
  VenueActivityDefinition,
  VenueExtra,
  VenueListingInput,
} from "@hooma/contracts/venues";
import { Coins, ShoppingBag, Tag } from "lucide-react";
import { useState } from "react";
import { VenueStep } from "./VenueGuide";
import { VenueAnswer } from "./VenueAnswer";
import { VenuePriceQuestion } from "./VenuePriceQuestion";
import { useVenuesText } from "./use-venues-text";
import { venueMoney } from "./venue-presentation";
import type { ListingChange } from "./ListingCapabilities";
export function useListingExtraQuestions(
  draft: VenueListingInput,
  activity: VenueActivityDefinition | undefined,
  update: ListingChange,
  editing: boolean,
) {
  const { t, catalogue, language } = useVenuesText();
  const [custom, setCustom] = useState("");
  const section = t("sectionOffer");
  const suggestions = [
    ...new Set([...(activity?.suggestedExtras ?? []), ...draft.extras.map((extra) => extra.name)]),
  ];
  function add(name: string) {
    if (
      name.trim() &&
      !draft.extras.some((extra) => extra.name === name.trim()) &&
      draft.extras.length < 30
    )
      update({
        extras: [
          ...draft.extras,
          { id: crypto.randomUUID(), name: name.trim(), priceMinor: 0, rateBasis: "BOOKING" },
        ],
      });
  }
  function change(id: string, patch: Partial<VenueExtra>) {
    update({
      extras: draft.extras.map((extra) => (extra.id === id ? { ...extra, ...patch } : extra)),
    });
  }
  return [
    <VenueStep
      key="extras"
      id="extras"
      answer={draft.extras.map((extra) => catalogue(extra.name)).join(" · ")}
      title={t("extrasQuestion")}
      section={section}
      contextIcon={<ShoppingBag size={19} />}
    >
      <p className="venue-prototype-note">{t("extrasQuestionNote")}</p>
      <div className="venue-guide-choices">
        {suggestions.map((name) => {
          const existing = draft.extras.find((extra) => extra.name === name);
          return (
            <VenueAnswer
              key={name}
              selected={Boolean(existing)}
              onClick={() => {
                if (existing)
                  update({ extras: draft.extras.filter((extra) => extra.id !== existing.id) });
                else add(name);
              }}
            >
              {catalogue(name)}
            </VenueAnswer>
          );
        })}
      </div>
      <label className="venue-prototype-field">
        <input
          aria-label={t("addExtra")}
          value={custom}
          maxLength={160}
          onChange={(e) => setCustom(e.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        className="venue-prototype-outline"
        disabled={!custom.trim()}
        onClick={() => {
          add(custom);
          setCustom("");
        }}
      >
        {t("addExtra")}
      </button>
    </VenueStep>,
    ...draft.extras.flatMap((extra) => [
      <VenueStep
        key={extra.id + "basis"}
        id={extra.id + "basis"}
        answer={t(extra.rateBasis)}
        title={t("extraBasisQuestion", { name: catalogue(extra.name) })}
        section={section}
        contextIcon={<Tag size={19} />}
      >
        <div className="venues-answer-list">
          {(["PERSON", "BOOKING", "UNIT"] as const).map((rateBasis) => (
            <VenueAnswer
              key={rateBasis}
              selected={rateBasis === extra.rateBasis}
              onClick={() => change(extra.id, { rateBasis })}
            >
              {t(rateBasis)}
            </VenueAnswer>
          ))}
        </div>
      </VenueStep>,
      <VenueStep
        key={extra.id + "fee"}
        id={extra.id + "fee"}
        answer={draft.currency ? venueMoney(extra.priceMinor, draft.currency, language) : ""}
        title={t("extraVenuePriceQuestion", { name: catalogue(extra.name) })}
        section={section}
        contextIcon={<Coins size={19} />}
      >
        <p className="venue-prototype-note">{t("includedPriceNote")}</p>
        <VenuePriceQuestion
          editing={editing}
          currency={draft.currency}
          value={extra.priceMinor}
          onChange={(priceMinor) => change(extra.id, { priceMinor })}
        />
        <VenueAnswer
          selected={Boolean(extra.requiresSizing)}
          onClick={() => change(extra.id, { requiresSizing: !extra.requiresSizing })}
        >
          {catalogue("Equipment sizing required")}
        </VenueAnswer>
      </VenueStep>,
    ]),
  ];
}
