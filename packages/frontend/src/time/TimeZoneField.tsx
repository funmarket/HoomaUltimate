import { useId, useState } from "react";
import { isIanaTimezone } from "./device-timezone";

const ZONES: readonly string[] =
  (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];

/**
 * A time zone chosen by name. The caller supplies the initial zone (typically the detected device zone), which is
 * shown in plain words; changing it is an explicit, searchable choice, and only a real IANA zone is accepted.
 */
export function TimeZoneField({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (zone: string) => void;
}) {
  const listId = useId();
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return (
      <div className="tournaments-field">
        <span>{label}</span>
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          onClick={() => setEditing(true)}
        >
          {value.replace(/_/g, " ")} · Change
        </button>
      </div>
    );
  }
  return (
    <label className="tournaments-field">
      <span>{label}</span>
      <input
        list={listId}
        value={value}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={!isIanaTimezone(value)}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={listId}>
        {ZONES.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
    </label>
  );
}
