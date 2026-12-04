export type RideVehicleValue = { make: string; model: string; color: string };

export function RideVehicleFields({
  value,
  onChange,
  disabled = false,
}: {
  readonly value: RideVehicleValue;
  readonly onChange: (value: RideVehicleValue) => void;
  readonly disabled?: boolean;
}) {
  return (
    <div className="ride-form__grid">
      {(["make", "model", "color"] as const).map((key) => (
        <label className="ride-field" key={key}>
          <span>{`Vehicle ${key}`}</span>
          <input
            value={value[key]}
            maxLength={80}
            disabled={disabled}
            onChange={(event) => onChange({ ...value, [key]: event.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
