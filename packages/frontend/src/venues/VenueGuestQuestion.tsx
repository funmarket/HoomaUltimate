import type { VenueGuestQuestion as Question } from "@hooma/contracts/venues";
import { VenueAnswer } from "./VenueAnswer";
import { useVenuesText } from "./use-venues-text";

export function VenueGuestQuestion({
  question,
  value,
  onChange,
}: {
  readonly question: Question;
  readonly value: string | number | undefined;
  readonly onChange: (value: string | number | undefined) => void;
}) {
  const { catalogue } = useVenuesText();
  if (question.options)
    return (
      <div className="venues-answer-list">
        {question.options.map((option) => (
          <VenueAnswer key={option} selected={option === value} onClick={() => onChange(option)}>
            {catalogue(option)}
          </VenueAnswer>
        ))}
        <input
          className="venues-validity"
          tabIndex={-1}
          required
          value={typeof value === "string" ? value : ""}
          aria-label={catalogue(question.label)}
          onChange={() => undefined}
        />
      </div>
    );
  const numeric = question.min !== undefined || question.max !== undefined;
  return (
    <label className="hooma-touch-field">
      <input
        aria-label={catalogue(question.label)}
        type={numeric ? "number" : "text"}
        inputMode={numeric ? "decimal" : "text"}
        required
        min={question.min}
        max={question.max}
        step={numeric ? "any" : undefined}
        maxLength={70}
        defaultValue={value ?? ""}
        onInput={(event) =>
          onChange(
            event.currentTarget.value
              ? numeric
                ? event.currentTarget.valueAsNumber
                : event.currentTarget.value
              : undefined,
          )
        }
      />
    </label>
  );
}
