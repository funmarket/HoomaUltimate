import "./play-form.css";
import "./play-switch.css";

/** One on/off row: words first, switch at the end. */
export function PlaySwitch({
  name,
  label,
  help,
  defaultChecked = false,
  disabled = false,
}: {
  readonly name: string;
  readonly label: string;
  readonly help?: string;
  readonly defaultChecked?: boolean;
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
        defaultChecked={defaultChecked}
        disabled={disabled}
      />
    </label>
  );
}
