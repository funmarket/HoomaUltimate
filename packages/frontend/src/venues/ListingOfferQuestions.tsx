import {
  VENUE_SALE_UNITS,
  saleSettings,
  venueSaleUnits,
  type VenueActivityDefinition,
  type VenueListingInput,
  type VenueOption,
  type VenueSaleUnit,
} from "@hooma/contracts/venues";
import { Coins, Tag, Ticket, Timer, Users } from "lucide-react";
import { VenueStep } from "./VenueGuide";
import { VenueAnswer } from "./VenueAnswer";
import { VenuePriceQuestion } from "./VenuePriceQuestion";
import { venueMoney } from "./venue-presentation";
import { VenueQuantityControl } from "./VenueQuantityControl";
import { newOption } from "./ListingOfferEditor";
import { useVenuesText } from "./use-venues-text";
import type { ListingChange } from "./ListingCapabilities";

function isTimed(unit: VenueSaleUnit) {
  return saleSettings(unit).unit === "SESSION";
}
function supportedUnit(option: VenueOption, allowed: readonly VenueSaleUnit[]) {
  return allowed.find((unit) => unit === option.catalogueUnit);
}
/** Reference offer order, backed by canonical resource and option IDs. */
export function useListingOfferQuestions(
  draft: VenueListingInput,
  activity: VenueActivityDefinition | undefined,
  update: ListingChange,
  sharedResourceIds: readonly string[],
  editing: boolean,
) {
  const { t, catalogue, language } = useVenuesText();
  const section = t("sectionOffer");
  const allowed = venueSaleUnits(draft.kind, activity, draft.attributes["class-format"]);
  const result = [];
  function changeOption(id: string, patch: Partial<VenueOption>) {
    update({
      options: draft.options.map((option) => (option.id === id ? { ...option, ...patch } : option)),
    });
  }
  for (const resource of draft.resources) {
    const options = draft.options.filter((option) => option.resourceId === resource.id);
    const main = options[0];
    if (!main) continue;
    const unit = supportedUnit(main, allowed);
    const suffix = draft.resources.length > 1 ? " · " + resource.name : "";
    const rid = (id: string) => id + "-" + resource.id;
    const label = (value: VenueSaleUnit) => catalogue(VENUE_SALE_UNITS[value].label);
    const chooseMain = (value: VenueSaleUnit) => {
      const settings = saleSettings(value);
      const matching = options.find((option) => option.catalogueUnit === value);
      const next = {
        ...main,
        ...settings,
        id: matching?.id ?? main.id,
        name: VENUE_SALE_UNITS[value].label,
        priceMinor: matching?.priceMinor ?? main.priceMinor,
        includedVisits:
          settings.unit === "VISIT_PACK" ? (matching?.includedVisits ?? 1) : undefined,
        maxUnits: 1,
        rateBasis: (draft.kind === "RENTAL" ? "BOOKING" : "PERSON") as VenueOption["rateBasis"],
      };
      update({
        options: [
          ...draft.options.filter((option) => option.resourceId !== resource.id),
          next,
          ...options
            .slice(1)
            .filter((option) => option.id !== next.id && option.catalogueUnit !== value),
        ],
      });
    };
    result.push(
      <VenueStep
        key={rid("unit")}
        id={rid("unit")}
        answer={unit ? label(unit) : ""}
        title={t(draft.kind === "GYM" ? "membershipTermQuestion" : "mainUnitQuestion") + suffix}
        section={section}
        contextIcon={<Ticket size={19} />}
      >
        <div className="venue-guide-choices">
          {allowed.map((value) => (
            <VenueAnswer
              key={value}
              selected={unit === value}
              icon={<Timer size={22} />}
              onClick={() => chooseMain(value)}
            >
              {label(value)}
            </VenueAnswer>
          ))}
        </div>
        <input
          className="venues-validity"
          required
          tabIndex={-1}
          aria-label={t("unit")}
          value={unit ?? ""}
          onChange={() => undefined}
        />
      </VenueStep>,
    );
    const flexible =
      unit &&
      draft.kind !== "GYM" &&
      isTimed(unit) &&
      !["Recurring weekly", "One-off event"].includes(String(draft.attributes["schedule-type"]));
    if (flexible) {
      const alternate = allowed.filter((value) => value !== unit && isTimed(value));
      if (alternate.length)
        result.push(
          <VenueStep
            key={rid("alternate")}
            id={rid("alternate")}
            answer={options
              .slice(1)
              .map((option) => catalogue(option.name))
              .join(" · ")}
            title={t("alternateDurationsQuestion") + suffix}
            section={section}
            contextIcon={<Timer size={19} />}
          >
            <div className="venue-guide-choices">
              {alternate.map((value) => {
                const existing = options.slice(1).find((option) => option.catalogueUnit === value);
                return (
                  <VenueAnswer
                    key={value}
                    icon={<Timer size={22} />}
                    selected={Boolean(existing)}
                    onClick={() =>
                      update({
                        options: existing
                          ? draft.options.filter((option) => option.id !== existing.id)
                          : [
                              ...draft.options,
                              {
                                ...newOption(draft.kind, resource, value),
                                name: VENUE_SALE_UNITS[value].label,
                                rateBasis: main.rateBasis,
                                maxUnits: Math.min(
                                  main.maxUnits,
                                  Math.floor(1440 / (saleSettings(value).durationMinutes || 60)),
                                ),
                                minQuantity: main.minQuantity,
                                maxQuantity: main.maxQuantity,
                              },
                            ],
                      })
                    }
                  >
                    {label(value)}
                  </VenueAnswer>
                );
              })}
            </div>
          </VenueStep>,
        );
    }
    for (const option of options.filter((option) => option.catalogueUnit === "CUSTOM_SLOT"))
      result.push(
        <VenueStep
          key={option.id + "minutes"}
          id={option.id + "minutes"}
          answer={String(option.durationMinutes)}
          title={t("customDurationQuestion") + suffix}
          section={section}
          contextIcon={<Timer size={19} />}
        >
          <VenueQuantityControl
            compact
            label={t("duration")}
            min={5}
            max={480}
            value={option.durationMinutes}
            onChange={(durationMinutes) =>
              changeOption(option.id, {
                durationMinutes,
                maxUnits: Math.min(option.maxUnits, Math.floor(1440 / durationMinutes)),
              })
            }
          />
        </VenueStep>,
      );
    if (
      draft.kind === "RENTAL" &&
      unit &&
      !["PER_NIGHT", "MULTI_DAY", "PLAYER_PACK", "HEAT_10", "PER_HEAT"].includes(unit)
    )
      result.push(
        <VenueStep
          key={rid("basis")}
          id={rid("basis")}
          answer={t(main.rateBasis)}
          title={t("rateBasisQuestion") + suffix}
          section={section}
          contextIcon={<Tag size={19} />}
        >
          <div className="venues-answer-list">
            {(["BOOKING", "PERSON"] as const).map((basis) => (
              <VenueAnswer
                key={basis}
                selected={main.rateBasis === basis}
                onClick={() =>
                  update({
                    options: draft.options.map((option) =>
                      option.resourceId === resource.id ? { ...option, rateBasis: basis } : option,
                    ),
                  })
                }
              >
                {t(basis)}
              </VenueAnswer>
            ))}
          </div>
        </VenueStep>,
      );
    if (draft.kind === "RENTAL" && unit && (isTimed(unit) || unit === "PER_NIGHT"))
      result.push(
        <VenueStep
          key={rid("units")}
          id={rid("units")}
          answer={String(main.maxUnits)}
          title={t(unit === "PER_NIGHT" ? "maxNightsQuestion" : "maxUnitsQuestion") + suffix}
          section={section}
          contextIcon={<Timer size={19} />}
        >
          <p className="venue-prototype-note">{t("singleBlockNote")}</p>
          <VenueQuantityControl
            compact
            label={t("maxUnits")}
            min={1}
            max={Math.max(
              1,
              Math.min(
                unit === "PER_NIGHT" ? 30 : 12,
                unit === "PER_NIGHT" ? 30 : Math.floor(1440 / main.durationMinutes),
              ),
            )}
            value={main.maxUnits}
            onChange={(maxUnits) =>
              update({
                options: draft.options.map((option) =>
                  option.resourceId === resource.id
                    ? {
                        ...option,
                        maxUnits: Math.max(
                          1,
                          Math.min(
                            maxUnits,
                            option.unit === "SESSION"
                              ? Math.floor(1440 / option.durationMinutes)
                              : option.unit === "NIGHT"
                                ? 30
                                : 14,
                          ),
                        ),
                      }
                    : option,
                ),
              })
            }
          />
        </VenueStep>,
      );
    for (const option of options) {
      if (option.unit === "VISIT_PACK")
        result.push(
          <VenueStep
            key={option.id + "visits"}
            id={option.id + "visits"}
            answer={String(option.includedVisits ?? 1)}
            title={t("visitsQuestion") + suffix}
            section={section}
            contextIcon={<Ticket size={19} />}
          >
            <VenueQuantityControl
              compact
              label={t("visits")}
              min={1}
              max={1000}
              value={option.includedVisits ?? 1}
              onChange={(includedVisits) => changeOption(option.id, { includedVisits })}
            />
          </VenueStep>,
        );
      result.push(
        <VenueStep
          key={option.id + "price"}
          id={option.id + "price"}
          answer={draft.currency ? venueMoney(option.priceMinor, draft.currency, language) : ""}
          title={
            (option.id === main.id
              ? t("mainVenuePriceQuestion")
              : t("alternateVenuePriceQuestion", { duration: catalogue(option.name) })) + suffix
          }
          section={section}
          contextIcon={<Coins size={19} />}
        >
          <p className="venue-prototype-note">
            {draft.currency} · {catalogue(option.name)} · {t(option.rateBasis)}
          </p>
          <VenuePriceQuestion
            editing={editing}
            currency={draft.currency}
            value={option.priceMinor}
            onChange={(priceMinor) => changeOption(option.id, { priceMinor })}
          />
        </VenueStep>,
      );
    }
    if (draft.kind !== "GYM") {
      result.push(
        <VenueStep
          key={rid("capacity")}
          id={rid("capacity")}
          answer={String(resource.capacity)}
          title={t("participantsCapacityQuestion") + suffix}
          section={section}
          contextIcon={<Users size={19} />}
        >
          <VenueQuantityControl
            compact
            label={t("capacity")}
            min={sharedResourceIds.includes(resource.id) ? resource.capacity : 1}
            max={sharedResourceIds.includes(resource.id) ? resource.capacity : 100}
            value={resource.capacity}
            onChange={(capacity) =>
              update({
                resources: draft.resources.map((item) =>
                  item.id === resource.id && !sharedResourceIds.includes(resource.id)
                    ? { ...item, capacity }
                    : item,
                ),
                options: draft.options.map((option) =>
                  option.resourceId === resource.id
                    ? {
                        ...option,
                        maxQuantity: capacity,
                        minQuantity: Math.min(option.minQuantity, capacity),
                      }
                    : option,
                ),
              })
            }
          />
        </VenueStep>,
      );
      if (resource.capacity > 1)
        result.push(
          <VenueStep
            key={rid("minimum")}
            id={rid("minimum")}
            answer={String(main.minQuantity)}
            title={t("minimumGroupQuestion") + suffix}
            section={section}
            contextIcon={<Users size={19} />}
          >
            <VenueQuantityControl
              compact
              label={t("minGroup")}
              min={1}
              max={main.maxQuantity}
              value={main.minQuantity}
              onChange={(minQuantity) =>
                update({
                  options: draft.options.map((option) =>
                    option.resourceId === resource.id ? { ...option, minQuantity } : option,
                  ),
                })
              }
            />
          </VenueStep>,
        );
      if (resource.capacity > 1)
        result.push(
          <VenueStep
            key={rid("maximum")}
            id={rid("maximum")}
            answer={String(main.maxQuantity)}
            title={t("maximumGroupQuestion") + suffix}
            section={section}
            contextIcon={<Users size={19} />}
          >
            <VenueQuantityControl
              compact
              label={t("maxGroup")}
              min={main.minQuantity}
              max={resource.capacity}
              value={main.maxQuantity}
              onChange={(maxQuantity) =>
                update({
                  options: draft.options.map((option) =>
                    option.resourceId === resource.id ? { ...option, maxQuantity } : option,
                  ),
                })
              }
            />
          </VenueStep>,
        );
    }
  }
  return result;
}
