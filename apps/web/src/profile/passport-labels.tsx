import { useProfileText, type ProfileTranslate } from "./use-profile-text";
import type { ProfileIdentity } from "@hooma/contracts/profile";

const identityKeys = {
  PLAYER: "player",
  FAN: "fan",
  GAMER: "gamer",
  ATHLETE: "athlete",
  REFEREE: "referee",
} as const satisfies Record<ProfileIdentity, Parameters<ProfileTranslate>[0]>;

const skillKeys = {
  BEGINNER: "beginner",
  INTERMEDIATE: "intermediate",
  ADVANCED: "advanced",
  MIXED: "mixed",
} as const;

export function formatFootballSkill(value: string, t: ProfileTranslate) {
  return Object.hasOwn(skillKeys, value)
    ? t(skillKeys[value as keyof typeof skillKeys])
    : formatPassportLabel(value);
}

export function PassportBadges({ identities }: { identities: readonly ProfileIdentity[] }) {
  const { t } = useProfileText();
  return (
    <div className="passport-badges" aria-label={t("hoomaIdentitiesLabel")}>
      {identities.length ? (
        identities.map((identity) => (
          <span key={identity} data-identity={identity}>
            {passportIdentityLabel(identity, t)}
          </span>
        ))
      ) : (
        <span>Ghost Rider</span>
      )}
    </div>
  );
}

export function passportIdentityLabel(identity: ProfileIdentity, t: ProfileTranslate) {
  return t(identityKeys[identity]);
}

export function formatPassportLabel(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
