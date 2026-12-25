import "./play-form.css";
import "./play-switch.css";

/** One on/off row: words first, switch at the end. */
export function PlaySwitch({
  name,
  label,
  help,
  defaultChecked = false,
  checked,
  onChange,
  disabled = false,
}: {
  readonly name: string;
  readonly label: string;
  readonly help?: string;
  readonly defaultChecked?: boolean;
  /** With `onChange`, the page holds the value instead of the form. */
  readonly checked?: boolean;
  readonly onChange?: (checked: boolean) => void;
  readonly disabled?: boolean;
}) {
  return (
    <label className="play-switch">
      <span>
        {label}
        {help ? <small>{help}</small> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        name={name}
        {...(checked === undefined ? { defaultChecked } : { checked })}
        onChange={(event) => onChange?.(event.target.checked)}
        disabled={disabled}
      />
    </label>
  );
}
