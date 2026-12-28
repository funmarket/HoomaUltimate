import type { ArenaAthlete } from "@hooma/contracts/arena";
import { athleteName } from "../athlete-name";
import { useArenaPicture } from "../use-arena-picture";

/** An athlete's picture, or the first letter of their name. */
export function GladiatorFace({
  athlete,
}: {
  readonly athlete: Pick<ArenaAthlete, "displayName" | "nickname" | "photoUrl">;
}) {
  const photoUrl = useArenaPicture(athlete.photoUrl);
  return photoUrl ? (
    <img className="gladiator-card__face" src={photoUrl} alt="" loading="lazy" />
  ) : (
    <span className="gladiator-card__face" aria-hidden="true">
      {athleteName(athlete).slice(0, 1).toUpperCase()}
    </span>
  );
}
