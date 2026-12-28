import { readArenaAge } from "./arena-age-answer";
import "./arena-form.css";

/** The athlete's own certification that they are old enough for Arena. Never ticked for them. */
export function Over16Check({
  checked,
  onChange,
}: {
  /** Left out, the form reads the box itself. */
  readonly checked?: boolean;
  readonly onChange?: (checked: boolean) => void;
}) {
  // Whoever told Arena they are under 16 may look around, and cannot certify.
  const under = readArenaAge() === "under";
  return (
    <label className="arena-form__certify">
      <input
        type="checkbox"
        name="over16"
        required
        checked={checked}
        onClick={under ? (event) => event.preventDefault() : undefined}
        onChange={onChange && ((event) => !under && onChange(event.target.checked))}
      />
      {under ? "HOOMA Arena is for athletes 16 and over." : "I certify that I'm 16 or older"}
    </label>
  );
}
