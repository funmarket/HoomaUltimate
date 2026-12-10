import type { PublicPitch } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";
import {
  pitchEnvironmentLabel,
  pitchFormatLabel,
  pitchSurfaceLabel,
} from "./pitch-resource-labels";

type PitchField = NonNullable<PublicPitch["resourcePricing"]>["rates"][number];

/**
 * The venue's bookable fields with their real attributes. Tapping a card chooses that field in
 * the booking section; the same component serves Browser and Telegram.
 */
export function PitchFieldCards({
  fields,
  selectedResourceId,
  onSelect,
}: {
  readonly fields: readonly PitchField[];
  readonly selectedResourceId: string;
  readonly onSelect: (resourceId: string) => void;
}) {
  if (fields.length === 0) return null;
  return (
    <section className="pitch-field-cards" aria-labelledby="pitch-field-cards-heading">
      <h2 id="pitch-field-cards-heading">Fields</h2>
      <ul>
        {fields.map((field) => {
          const selected = field.resourceId === selectedResourceId;
          return (
            <li key={field.resourceId}>
              <button
                type="button"
                className="pitch-field-card"
                aria-pressed={selected}
                onClick={() => onSelect(field.resourceId)}
              >
                <span className="pitch-field-card__head">
                  <strong>{field.name}</strong>
                  {selected ? <span className="pitch-field-card__selected">Selected</span> : null}
                </span>
                <span className="pitch-field-card__chips">
                  <span>{pitchFormatLabel(field.format)}</span>
                  <span>{pitchSurfaceLabel(field.surfaceType)}</span>
                  <span>{pitchEnvironmentLabel(field.environment)}</span>
                  {field.floodlit ? <span>Floodlit</span> : null}
                  <span>{field.slotDurationMinutes} min</span>
                </span>
                <span className="pitch-field-card__price">
                  From {formatPitchHourlyRate(field.amountMinor, field.currency)} {field.currency} /
                  hour
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
