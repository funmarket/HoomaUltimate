import { UserAvatar } from "@hooma/ui/media";
import type { ProfileIdentity } from "@hooma/contracts/profile";
import { resolveCanonicalUserPhotoUrl, useHoomaFrontend } from "@hooma/frontend/profile";

const identityLabels: Record<ProfileIdentity, string> = {
  PLAYER: "Player",
  FAN: "Fan",
  GAMER: "Gamer",
  ATHLETE: "Athlete",
};

export function PassportBadges({ identities }: { identities: readonly ProfileIdentity[] }) {
  return (
    <div className="passport-badges" aria-label="HOOMA identities">
      {identities.length ? (
        identities.map((identity) => (
          <span key={identity} data-identity={identity}>
            {identityLabels[identity]}
          </span>
        ))
      ) : (
        <span>Ghost Rider</span>
      )}
    </div>
  );
}

export function passportIdentityLabel(identity: ProfileIdentity) {
  return identityLabels[identity];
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
}: {
  presentation: { displayName: string; username: string; photoUrl: string | null };
  identities?: readonly ProfileIdentity[] | undefined;
  player?:
    | {
        overallRating: number;
        skillLevel: string;
        preferredPositions: readonly string[];
      }
    | null
    | undefined;
}) {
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
        <dl className="hooma-passport-stats" aria-label="Football profile">
          <div>
            <dt>Rating</dt>
            <dd className="hooma-passport-card__ovr">{player.overallRating}</dd>
          </div>
          <div>
            <dt>Position</dt>
            <dd>{player.preferredPositions[0] || "—"}</dd>
          </div>
          <div>
            <dt>Play style</dt>
            <dd>{formatPassportLabel(player.skillLevel)}</dd>
          </div>
        </dl>
      ) : null}
    </header>
  );
}
