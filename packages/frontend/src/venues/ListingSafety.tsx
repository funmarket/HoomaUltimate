import {
  allowedVenueSafetyFlags,
  VENUE_SAFETY_FLAGS,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import type { ListingChange } from "./ListingCapabilities";
import { useVenuesText } from "./use-venues-text";

export function ListingSafety({
  draft,
  update,
  part,
}: {
  readonly draft: VenueListingInput;
  readonly update: ListingChange;
  readonly part: "flags" | "age" | "instructions";
}) {
  const { catalogue } = useVenuesText();
  const safety: NonNullable<VenueListingInput["safety"]> = draft.safety ?? { flags: [] };
  if (part === "age")
    return (
      <label className="hooma-touch-field">
        <input
          aria-label={catalogue("Minimum age")}
          type="number"
          min={0}
          max={99}
          inputMode="numeric"
          value={safety.minimumAge ?? ""}
          onChange={(event) =>
            update({
              safety: {
                ...safety,
                minimumAge: event.currentTarget.value
                  ? event.currentTarget.valueAsNumber
                  : undefined,
              },
            })
          }
        />
      </label>
    );
  if (part === "instructions")
    return (
      <label className="hooma-touch-field">
        <textarea
          aria-label={catalogue("Safety & access instructions")}
          rows={4}
          maxLength={2000}
          value={safety.instructions ?? ""}
          onChange={(event) =>
            update({ safety: { ...safety, instructions: event.currentTarget.value } })
          }
        />
      </label>
    );
  return (
    <div className="venues-answer-list">
      {allowedVenueSafetyFlags(draft).map((flag) => (
        <label className="venues-check" key={flag}>
          <input
            type="checkbox"
            checked={safety.flags.includes(flag)}
            onChange={(event) =>
              update({
                safety: {
                  ...safety,
                  flags: event.currentTarget.checked
                    ? [...safety.flags, flag]
                    : safety.flags.filter((item) => item !== flag),
                },
              })
            }
          />
          {catalogue(VENUE_SAFETY_FLAGS[flag])}
        </label>
      ))}
    </div>
  );
}
