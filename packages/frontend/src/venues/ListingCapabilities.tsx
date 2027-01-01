import {
  VENUE_ACTIVITY_CATALOG,
  VENUE_AMENITIES,
  VENUE_CUSTOM_ACTIVITY_FIELDS,
  type VenueActivityDefinition,
  type VenueActivityField,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import { useState } from "react";
import { useVenuesText } from "./use-venues-text";

export type ListingChange = (update: Partial<VenueListingInput>) => void;
type Attribute = VenueListingInput["attributes"][string];

export function listingCapabilities(
  draft: VenueListingInput,
  activity?: VenueActivityDefinition,
) {
  const options = draft.options;
  const programs = draft.attributes["gym-programs"];
  const definitions = [
    ...(activity?.fields ?? VENUE_CUSTOM_ACTIVITY_FIELDS[draft.kind]),
    ...VENUE_ACTIVITY_CATALOG.filter(({ id }) => Array.isArray(programs) && programs.includes(id)).flatMap(({ fields }) => fields),
  ];
  const unique = new Map(definitions.map((field) => [field.id, field]));
  return [...unique.values()].filter(({ appliesWhen }) => {
    if (!appliesWhen) return true;
    if ("field" in appliesWhen) {
      const value = draft.attributes[appliesWhen.field];
      return appliesWhen.equals === undefined ? Boolean(value) : value === appliesWhen.equals;
    }
    if ("unit" in appliesWhen) return options.some((option) => option.catalogueUnit === appliesWhen.unit);
    if ("units" in appliesWhen) return options.some((option) => option.catalogueUnit && appliesWhen.units.includes(option.catalogueUnit));
    return Array.isArray(programs) && appliesWhen.gymPrograms.some((id) => programs.includes(id));
  });
}

function CapabilityField({
  field,
  value,
  onChange,
}: {
  readonly field: VenueActivityField;
  readonly value: Attribute | undefined;
  readonly onChange: (value?: Attribute) => void;
}) {
  const { t, catalogue } = useVenuesText();
  const label = catalogue(field.label);
  if (field.type === "boolean") {
    return (
      <label className="venues-check">
        <input type="checkbox" checked={value === true} onChange={(event) => onChange(event.currentTarget.checked ? true : undefined)} />
        {label}
      </label>
    );
  }
  if (field.type === "multi") {
    const chosen = Array.isArray(value) ? value : [];
    return (
      <fieldset>
        <legend>{label}</legend>
        {field.options?.map((option) => (
          <label key={option} className="venues-check">
            <input type="checkbox" checked={chosen.includes(option)} onChange={(event) => onChange(
              event.currentTarget.checked ? [...chosen, option] : chosen.filter((item) => item !== option),
            )} />
            {catalogue(option)}
          </label>
        ))}
      </fieldset>
    );
  }
  if (field.type === "select") {
    return (
      <label className="venues-field">{label}
        <select required={field.required} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.currentTarget.value || undefined)}>
          <option value="">{t("choose")}</option>
          {field.options?.map((option) => <option key={option} value={option}>{catalogue(option)}</option>)}
        </select>
      </label>
    );
  }
  return (
    <label className="venues-field">{label}
      <input type={field.format ?? field.type} required={field.required} maxLength={160}
        min={field.min} max={field.max} step={field.step} value={typeof value === "number" || typeof value === "string" ? value : ""}
        onChange={(event) => {
          const next = event.currentTarget.value;
          onChange(next ? field.type === "number" ? event.currentTarget.valueAsNumber : next : undefined);
        }} />
    </label>
  );
}

export function ListingCapabilities({
  draft,
  activity,
  update,
}: {
  readonly draft: VenueListingInput;
  readonly activity?: VenueActivityDefinition | undefined;
  readonly update: ListingChange;
}) {
  const { t, catalogue } = useVenuesText();
  const [query, setQuery] = useState("");
  const fields = listingCapabilities(draft, activity);
  const programs = draft.attributes["gym-programs"];
  const chosen = Array.isArray(programs) ? programs : [];
  function setAttribute(id: string, value?: Attribute) {
    const attributes = { ...draft.attributes };
    if (value === undefined) delete attributes[id];
    else attributes[id] = value;
    update({ attributes });
  }
  return (
    <div className="venues-editor">
      {draft.kind === "GYM" ? (
        <fieldset>
          <legend>{t("programs")}</legend>
          <label className="venues-field">{t("findActivity")}
            <input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
          </label>
          {VENUE_ACTIVITY_CATALOG.filter((item) => item.gymProgram &&
            catalogue(item.label).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(({ id, label }) => (
            <label key={id} className="venues-check">
              <input type="checkbox" checked={chosen.includes(id)} onChange={(event) => setAttribute("gym-programs",
                event.currentTarget.checked ? [...chosen, id] : chosen.filter((item) => item !== id),
              )} />
              {catalogue(label)}
            </label>
          ))}
          <label className="venues-field">{t("customGymProgram")}
            <input maxLength={160} value={String(draft.attributes["custom-gym-program"] ?? "")}
              onChange={(event) => setAttribute("custom-gym-program", event.currentTarget.value || undefined)} />
          </label>
        </fieldset>
      ) : null}
      {fields.map((field) => (
        <CapabilityField key={field.id} field={field} value={draft.attributes[field.id]}
          onChange={(value) => setAttribute(field.id, value)} />
      ))}
      <fieldset>
        <legend>{t("amenities")}</legend>
        {VENUE_AMENITIES.map((amenity) => (
          <label key={amenity} className="venues-check">
            <input type="checkbox" checked={draft.amenities.includes(amenity)} onChange={(event) => update({
              amenities: event.currentTarget.checked
                ? [...draft.amenities, amenity]
                : draft.amenities.filter((name) => name !== amenity),
            })} />
            {catalogue(amenity)}
          </label>
        ))}
      </fieldset>
    </div>
  );
}
