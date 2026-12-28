import { useHoomaTranslation } from "../i18n/instance.js";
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
  const { t } = useHoomaTranslation("common");
  return (
    <div
        className="hooma-settings-options"
        role="radiogroup"
        aria-label={t("settings.appearance.ariaLabel")}
      >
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
              <strong>
                {t(`settings.appearance.choices.${choice.value}.label`, {
                  defaultValue: choice.label,
                })}
              </strong>
              <small>
                {t(`settings.appearance.choices.${choice.value}.description`, {
                  defaultValue: choice.description,
                })}
              </small>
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
  const { t } = useHoomaTranslation("common");
  return (
    <section className="hooma-settings-panel">
      <p className="eyebrow">{t("settings.appearance.eyebrow")}</p>
      <h2>{t("settings.appearance.heading")}</h2>
      <AppearanceOptions {...props} />
    </section>
  );
}
