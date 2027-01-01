import {
  allowedVenueSafetyFlags,
  VENUE_SAFETY_FLAGS,
  type VenueListingInput,
} from "@hooma/contracts/venues";
import type { ListingChange } from "./ListingCapabilities";
import { ShieldCheck } from "lucide-react";
import { VenueAnswer } from "./VenueAnswer";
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
      <label className="venue-prototype-field venue-question-input">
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
      <label className="venue-prototype-field venue-question-input">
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
    <div className="venue-guide-choices">
      {allowedVenueSafetyFlags(draft).map((flag) => (
        <VenueAnswer
          key={flag}
          icon={<ShieldCheck size={21} />}
          selected={safety.flags.includes(flag)}
          onClick={() =>
            update({
              safety: {
                ...safety,
                flags: safety.flags.includes(flag)
                  ? safety.flags.filter((item) => item !== flag)
                  : [...safety.flags, flag],
              },
            })
          }
        >
          {catalogue(VENUE_SAFETY_FLAGS[flag])}
        </VenueAnswer>
      ))}
    </div>
  );
}
