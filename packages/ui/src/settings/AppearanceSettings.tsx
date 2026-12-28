export interface AppearanceChoice {
  readonly value: string;
  readonly label: string;
  readonly description: string;
}

type AppearanceProps = {
  readonly mode: string;
  readonly choices: readonly AppearanceChoice[];
  readonly onChange: (mode: string) => void;
};

/** The themes to choose from, the same in Settings and wherever else the theme can be changed. */
export function AppearanceOptions({ mode, choices, onChange }: AppearanceProps) {
  return (
    <div className="hooma-settings-options" role="radiogroup" aria-label="Appearance">
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          className="hooma-settings-option hooma-outline-control"
          role="radio"
          aria-checked={mode === choice.value}
          onClick={() => onChange(choice.value)}
        >
          <span>
            <strong>{choice.label}</strong>
            <small>{choice.description}</small>
          </span>
          <span className="hooma-settings-option__check" aria-hidden="true">
            {mode === choice.value ? "✓" : ""}
          </span>
        </button>
      ))}
    </div>
  );
}

export function AppearanceSettings(props: AppearanceProps) {
  return (
    <section className="hooma-settings-panel">
      <p className="eyebrow">APPEARANCE</p>
      <h2>Settings</h2>
      <AppearanceOptions {...props} />
    </section>
  );
}
