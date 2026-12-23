import type { ReactNode } from "react";

/** A labelled group of tappable tiles backed by native radios, so the form submits and validates it. */
export function PlayChoices({
  legend,
  name,
  options,
  value,
  defaultValue,
  onChange,
  required,
  layout = "",
  children,
}: {
  readonly legend: string;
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
  /** Tile arrangement, styled by `play-create__tiles--*`. */
  readonly layout?: string;
  /** Hint or status shown under the tiles. */
  readonly children?: ReactNode;
}) {
  return (
    <fieldset className="play-create__group">
      <legend>{legend}</legend>
      <div className={`play-create__tiles play-create__tiles--${layout}`}>
        {options.map((option) => (
          <label key={option.value} className="play-create__choice">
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
            {option.icon}
            <span dir="auto">{option.label}</span>
            {option.note ? <small>{option.note}</small> : null}
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}
