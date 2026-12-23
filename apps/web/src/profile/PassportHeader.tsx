import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useProfileText, type ProfileTranslate } from "./use-profile-text";
import { UserAvatar } from "@hooma/ui/media";
import type { ProfileIdentity } from "@hooma/contracts/profile";
import { resolveCanonicalUserPhotoUrl, useHoomaFrontend } from "@hooma/frontend/profile";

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

export function PassportHeader({
  presentation,
  identities,
  player,
  hoomaScore,
}: {
  presentation: { displayName: string; username: string; photoUrl: string | null };
  identities?: readonly ProfileIdentity[] | undefined;
  hoomaScore?: number | null | undefined;
  player?:
    | {
        overallRating: number;
        skillLevel: string;
        preferredPositions: readonly string[];
      }
    | null
    | undefined;
}) {
  const { t } = useProfileText();
  const { t: common } = useHoomaTranslation("common");
  const { transport } = useHoomaFrontend();
  const photoUrl = resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl);

  return (
    <header className="hooma-passport-card">
      <div className="hooma-passport-card__photo" aria-hidden="true">
        <UserAvatar src={photoUrl} displayName={presentation.displayName} />
      </div>
      <div className="hooma-passport-card__copy">
        <p className="hooma-passport-card__kicker">HOOMA Passport</p>
        <h1>{presentation.displayName}</h1>
        <p className="hooma-passport-card__handle">@{presentation.username}</p>
        {identities ? <PassportBadges identities={identities} /> : null}
      </div>
      {player ? (
        <dl className="hooma-passport-stats" aria-label={t("footballProfile")}>
          {hoomaScore !== undefined ? (
            <div>
              <dt>{common("playerCardStats.score")}</dt>
              <dd className="hooma-passport-card__ovr">{hoomaScore ?? "—"}</dd>
            </div>
          ) : null}
          <div>
            <dt>{t("position")}</dt>
            <dd>{player.preferredPositions[0] || "—"}</dd>
          </div>
          <div>
            <dt>{t("playStyle")}</dt>
            <dd>{formatFootballSkill(player.skillLevel, t)}</dd>
          </div>
        </dl>
      ) : null}
    </header>
  );
}
