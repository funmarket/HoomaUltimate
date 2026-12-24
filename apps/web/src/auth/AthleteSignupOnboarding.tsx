import { useState } from "react";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { athleteSports, joinAsAthlete } from "@hooma/frontend/athlete-signup";
import type { HoomaTransport } from "@hooma/frontend/shell";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useProfileText, type ProfileTranslate } from "../profile/use-profile-text";

export type AthleteSignupSelection = {
  readonly enabled: boolean;
  readonly sports: readonly AthletesSport[];
  readonly privateConsent: boolean;
};

export function useAthleteSignupSelection() {
  const [selection, setSelection] = useState<AthleteSignupSelection>({
    enabled: false,
    sports: [],
    privateConsent: false,
  });

  return {
    selection,
    setEnabled: (enabled: boolean) => setSelection((current) => ({ ...current, enabled })),
    setPrivateConsent: (privateConsent: boolean) =>
      setSelection((current) => ({ ...current, privateConsent })),
    toggleSport: (sport: AthletesSport) =>
      setSelection((current) => ({
        ...current,
        sports: current.sports.includes(sport)
          ? current.sports.filter((item) => item !== sport)
          : [...current.sports, sport],
      })),
  };
}

export function validateAthleteSignupSelection(
  selection: AthleteSignupSelection,
  t: ProfileTranslate,
): string | null {
  if (!selection.enabled) return null;
  if (selection.sports.length === 0) return t("athleteSetupSportRequired");
  return selection.privateConsent ? null : t("athleteSetupConsentRequired");
}

export async function completeAthleteSignup(
  selection: AthleteSignupSelection,
  transport: HoomaTransport,
): Promise<void> {
  if (selection.enabled) await joinAsAthlete(transport, selection.sports);
}

export function AthleteSignupFields({
  onboarding,
}: {
  readonly onboarding: ReturnType<typeof useAthleteSignupSelection>;
}) {
  const { t } = useProfileText();
  const { t: sportText } = useHoomaTranslation("athletes");
  const { selection } = onboarding;
  return (
    <div className="athlete-signup">
      <label className="athlete-signup__choice">
        <input
          type="checkbox"
          checked={selection.enabled}
          onChange={(event) => onboarding.setEnabled(event.target.checked)}
        />
        {t("imAnAthlete")}
      </label>
      {selection.enabled ? (
        <fieldset>
          <legend>{t("sportsIDo")}</legend>
          <div className="athlete-signup__sports">
            {athleteSports.map(({ value, label }) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={selection.sports.includes(value)}
                  onChange={() => onboarding.toggleSport(value)}
                />
                {sportText(`sport${value}`, { defaultValue: label })}
              </label>
            ))}
          </div>
          <label className="athlete-signup__choice">
            <input
              type="checkbox"
              checked={selection.privateConsent}
              onChange={(event) => onboarding.setPrivateConsent(event.target.checked)}
            />
            {t("athletePrivateConsent")}
          </label>
          <p>{t("athleteSetupHelp")}</p>
        </fieldset>
      ) : null}
    </div>
  );
}
