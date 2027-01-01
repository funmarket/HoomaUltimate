import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_AMENITIES,
  venueActivityFields,
  venueSearchTerm,
  type VenueActivityDefinition,
  type VenueActivityField,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { useState } from "react";
import { CircleDot, Search, Plus } from "lucide-react";
import { VenueAnswer } from "./VenueAnswer";
import { useVenuesText } from "./use-venues-text";
export type ListingChange = (update: Partial<VenueListingInput>) => void;
type Attribute = VenueListingInput["attributes"][string];
export const listingCapabilities = venueActivityFields;
function ChoiceGrid({
  choices,
  selected,
  onChange,
}: {
  choices: readonly string[];
  selected: readonly string[];
  onChange: (choice: string) => void;
}) {
  const { catalogue } = useVenuesText();
  const single = choices.length <= 3 || choices.some((choice) => choice.length > 23);
  return (
    <div className={single ? "venues-answer-list" : "venue-guide-choices"}>
      {choices.map((choice) => (
        <VenueAnswer
          key={choice}
          icon={<CircleDot size={21} />}
          selected={selected.includes(choice)}
          onClick={() => onChange(choice)}
        >
          {catalogue(choice)}
        </VenueAnswer>
      ))}
    </div>
  );
}
function CapabilityField({
  field,
  value,
  onChange,
}: {
  field: VenueActivityField;
  value: Attribute | undefined;
  onChange: (value?: Attribute) => void;
}) {
  const { catalogue } = useVenuesText();
  const label = catalogue(field.label);
  if (field.type === "boolean")
    return (
      <VenueAnswer selected={value === true} onClick={() => onChange(value !== true)}>
        {label}
      </VenueAnswer>
    );
  if (field.type === "multi") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <>
        <ChoiceGrid
          choices={field.options ?? []}
          selected={selected}
          onChange={(choice) =>
            onChange(
              selected.includes(choice)
                ? selected.filter((item) => item !== choice)
                : [...selected, choice],
            )
          }
        />
        {field.required ? (
          <input
            className="venues-validity"
            required
            tabIndex={-1}
            value={selected.join(",")}
            aria-label={label}
            onChange={() => undefined}
          />
        ) : null}
      </>
    );
  }
  if (field.type === "select")
    return (
      <>
        <ChoiceGrid
          choices={field.options ?? []}
          selected={typeof value === "string" ? [value] : []}
          onChange={(choice) => onChange(choice === value && !field.required ? undefined : choice)}
        />
        <input
          className="venues-validity"
          required={field.required}
          tabIndex={-1}
          value={typeof value === "string" ? value : ""}
          aria-label={label}
          onChange={() => undefined}
        />
      </>
    );
  return (
    <label className="venue-prototype-field venue-question-input">
      <input
        aria-label={label}
        type={field.format ?? field.type}
        required={field.required}
        maxLength={160}
        min={field.min}
        max={field.max}
        step={field.step}
        value={typeof value === "string" || typeof value === "number" ? value : ""}
        onChange={(e) =>
          onChange(
            e.currentTarget.value
              ? field.type === "number"
                ? e.currentTarget.valueAsNumber
                : e.currentTarget.value
              : undefined,
          )
        }
      />
    </label>
  );
}
export function ListingCapabilities({
  draft,
  activity,
  update,
  part,
  onCustomGym,
  customGym,
}: {
  draft: VenueListingInput;
  activity?: VenueActivityDefinition | undefined;
  update: ListingChange;
  part: string;
  onCustomGym?: () => void;
  customGym?: boolean;
}) {
  const { t, catalogue } = useVenuesText();
  const [query, setQuery] = useState("");
  function setAttribute(id: string, value?: Attribute) {
    const attributes = { ...draft.attributes };
    if (value === undefined) delete attributes[id];
    else attributes[id] = value;
    update({ attributes });
  }
  if (part === "programs") {
    const chosen = Array.isArray(draft.attributes["gym-programs"])
      ? draft.attributes["gym-programs"]
      : [];
    const programs = VENUE_ACTIVITY_CATALOG.filter(
      (item) =>
        item.gymProgram &&
        [item.label, catalogue(item.label), ...(item.aliases ?? [])].some((text) =>
          venueSearchTerm(text).includes(venueSearchTerm(query)),
        ),
    );
    return (
      <>
        <p className="venue-prototype-note">{t("gymProgramsNote")}</p>
        <label className="venue-activity-search">
          <Search size={19} />
          <input
            type="search"
            aria-label={t("findActivity")}
            placeholder={t("searchActivitiesHint")}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        </label>
        <div className="venue-guide-choices">
          {programs.map((item) => (
            <VenueAnswer
              key={item.id}
              icon={<CircleDot size={21} />}
              selected={chosen.includes(item.id)}
              description={item.note ? catalogue(item.note) : undefined}
              onClick={() =>
                setAttribute(
                  "gym-programs",
                  chosen.includes(item.id)
                    ? chosen.filter((id) => id !== item.id)
                    : [...chosen, item.id],
                )
              }
            >
              {catalogue(item.label)}
            </VenueAnswer>
          ))}
        </div>
        <button
          type="button"
          className="venue-prototype-outline"
          aria-pressed={customGym}
          onClick={onCustomGym}
        >
          <Plus size={19} />
          {t("otherCustomActivity")}
        </button>
      </>
    );
  }
  if (part === "amenities")
    return (
      <ChoiceGrid
        choices={VENUE_AMENITIES}
        selected={draft.amenities}
        onChange={(amenity) =>
          update({
            amenities: draft.amenities.includes(amenity)
              ? draft.amenities.filter((item) => item !== amenity)
              : [...draft.amenities, amenity],
          })
        }
      />
    );
  const field = listingCapabilities(draft, activity).find((item) => item.id === part);
  return field ? (
    <CapabilityField
      field={field}
      value={draft.attributes[field.id]}
      onChange={(value) => setAttribute(field.id, value)}
    />
  ) : null;
}
