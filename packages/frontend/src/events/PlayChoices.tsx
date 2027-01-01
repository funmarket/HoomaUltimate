import type { ReactNode } from "react";
import { Check } from "lucide-react";

/** A labelled group of tappable options backed by native radios, so the form submits and validates it. */
export function PlayChoices({
  legend,
  hideLegend = false,
  name,
  options,
  value,
  defaultValue,
  onChange,
  required,
  layout,
  children,
}: {
  readonly legend: string;
  readonly hideLegend?: boolean;
  readonly name: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
    readonly icon?: ReactNode;
    readonly note?: ReactNode;
  }[];
  /** Controlled selection; leave out and give `defaultValue` for an uncontrolled group. */
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onChange?: (value: string) => void;
  readonly required?: boolean;
  /** Arrangement, styled by `.play-options--*`. */
  readonly layout: "formats" | "levels" | "rail" | "fit" | "pills" | "joined" | "switch" | "cards";
  /** Hint, status or follow-up field under the options. */
  readonly children?: ReactNode;
}) {
  return (
    <fieldset className="play-group">
      <legend className={hideLegend ? "play-hidden" : undefined}>{legend}</legend>
      <div className={`play-options play-options--${layout}`}>
        {options.map((option) => (
          <label key={option.value} className="play-option">
            <input
              type="radio"
              name={name}
              value={option.value}
              required={required}
              {...(value === undefined
                ? { defaultChecked: option.value === defaultValue }
                : { checked: option.value === value })}
              onChange={() => onChange?.(option.value)}
            />
            {layout === "cards" ? (
              <>
                {option.icon ? <span className="play-choice-card__icon">{option.icon}</span> : null}
                <span className="play-choice-card__copy" dir="auto">
                  <span>{option.label}</span>
                  {option.note ? <small>{option.note}</small> : null}
                </span>
                <Check className="play-choice-card__check" size={20} aria-hidden="true" />
              </>
            ) : (
              <>
                {option.icon}
                <span dir="auto">{option.label}</span>
                {option.note ? <small>{option.note}</small> : null}
              </>
            )}
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}
