import { UserAvatar } from "@hooma/ui/media";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import { sportLabel } from "../athletes/sports";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import "./athlete-card.css";

export const athleteName = (athlete: Pick<ArenaAthlete, "nickname" | "displayName">) =>
  athlete.nickname || athlete.displayName;

/** One athlete, with what you can do together. A guest's buttons lead through signing in. */
export function AthleteCard({
  athlete,
  signInHref,
  onChallenge,
  onWhistle,
}: {
  readonly athlete: ArenaAthlete;
  /** Set for a guest. */
  readonly signInHref: string | null;
  /** Null when HOOMA has no challenge in any of their sports. */
  readonly onChallenge: (() => void) | null;
  readonly onWhistle: (() => void) | null;
}) {
  const { transport } = useHoomaFrontend();
  const name = athleteName(athlete);
  const action = (label: string, className: string, act: () => void) =>
    signInHref ? (
      <a className={className} href={signInHref} aria-label={`${label} ${name}`}>
        {label}
      </a>
    ) : (
      <button type="button" className={className} aria-label={`${label} ${name}`} onClick={act}>
        {label}
      </button>
    );
  return (
    <article className="athlete-card" aria-label={name}>
      <span className="athlete-card__photo" aria-hidden="true">
        <UserAvatar
          src={resolveCanonicalUserPhotoUrl(athlete.photoUrl, transport.baseUrl)}
          displayName={athlete.displayName}
        />
      </span>
      <div className="athlete-card__who">
        <h3 dir="auto">{name}</h3>
        <p>@{athlete.username}</p>
        <p className="athlete-card__sports">{athlete.sports.map(sportLabel).join(" · ")}</p>
      </div>
      <div className="athlete-card__actions">
        {onChallenge
          ? action("Challenge", "hooma-touch-action hooma-touch-action--primary", onChallenge)
          : null}
        {onWhistle ? action("Whistle", "hooma-touch-action", onWhistle) : null}
      </div>
    </article>
  );
}
