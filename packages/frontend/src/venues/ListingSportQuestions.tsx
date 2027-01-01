import {
  type VenueActivityDefinition,
  type VenueActivityField,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { venueCategoryIcon } from "./venue-category-icons";
import {
  ListingCapabilities,
  listingCapabilities,
  type ListingChange,
} from "./ListingCapabilities";
import { VenueAnswer } from "./VenueAnswer";
import { VenueStep } from "./VenueGuide";
import { ownerQuestionGroups } from "./venue-owner-question-groups";
import { useVenuesText } from "./use-venues-text";
/** Preserve the reference's groups and order without copying the authoritative activity fields. */
export function useListingSportQuestions(
  draft: VenueListingInput,
  activity: VenueActivityDefinition | undefined,
  update: ListingChange,
) {
  const { t, catalogue } = useVenuesText();
  const fields = listingCapabilities(draft, activity);
  const Icon = venueCategoryIcon(activity?.category ?? draft.customCategory);
  const section = t("sectionOffer");
  const byId = new Map(fields.map((field) => [field.id, field]));
  function step(field: VenueActivityField) {
    const value = draft.attributes[field.id];
    return (
      <VenueStep
        key={"feature-" + field.id}
        id={"feature-" + field.id}
        title={catalogue(field.label)}
        section={section}
        contextIcon={<Icon size={19} />}
        answer={
          Array.isArray(value)
            ? value.map(catalogue).join(" · ")
            : value === undefined
              ? ""
              : typeof value === "boolean"
                ? t(value ? "yes" : "no")
                : typeof value === "string"
                  ? catalogue(value)
                  : String(value)
        }
      >
        <ListingCapabilities draft={draft} activity={activity} update={update} part={field.id} />
      </VenueStep>
    );
  }
  const leading = ["class-format", "schedule-type"].flatMap((id) => {
    const field = byId.get(id);
    byId.delete(id);
    return field ? [step(field)] : [];
  });
  const groups = ownerQuestionGroups[draft.activityId] ?? [];
  const grouped = groups.map(
    ([label, ids]) =>
      [
        label,
        ids.flatMap((id) => {
          const field = byId.get(id);
          byId.delete(id);
          return field ? [field] : [];
        }),
      ] as const,
  );
  if (byId.size) grouped.push([t("activity"), [...byId.values()]]);
  const questions = grouped.flatMap(([group, items], index) => {
    const selections = items.filter((field) => field.type === "boolean");
    const chosen = selections.filter((field) => draft.attributes[field.id] === true);
    return [
      ...items.filter((field) => field.type !== "boolean").map(step),
      ...(selections.length
        ? [
            <VenueStep
              key={"switches-" + index}
              id={"switches-" + index}
              section={section}
              title={t("featuresQuestion")}
              contextIcon={<Icon size={19} />}
              answer={chosen.map((field) => catalogue(field.label)).join(" · ")}
            >
              <p className="venue-prototype-note">
                {group.startsWith("More about ")
                  ? t("moreAboutActivity", { activity: catalogue(group.slice(11)) })
                  : catalogue(group)}
              </p>
              <div className="venue-guide-choices">
                {selections.map((field) => (
                  <VenueAnswer
                    key={field.id}
                    selected={draft.attributes[field.id] === true}
                    onClick={() =>
                      update({
                        attributes: {
                          ...draft.attributes,
                          [field.id]: draft.attributes[field.id] !== true,
                        },
                      })
                    }
                  >
                    {catalogue(field.label)}
                  </VenueAnswer>
                ))}
              </div>
            </VenueStep>,
          ]
        : []),
    ];
  });
  return { leading, questions };
}
