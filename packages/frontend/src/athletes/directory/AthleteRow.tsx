import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { ArenaPassportRow } from "@hooma/contracts/arena-passport";
import { arenaPath } from "../../arena/arena-path";
import { PassportPicture } from "../../arena/passport/PassportPicture";
import { LEVELS } from "../../arena/passport/passport-text";
import { sportLabel } from "../sports";
import { countryName } from "./country-names";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.slice(0, 1))
    .join("")
    .toUpperCase();

/** One published athlete. The whole row opens their Passport. */
export function AthleteRow({ athlete }: { readonly athlete: ArenaPassportRow }) {
  const what = [athlete.sports.map(sportLabel).join(" · "), athlete.disciplines.join(" / ")];
  const where = [athlete.city, countryName(athlete.country)].filter(Boolean).join(", ");
  const level = LEVELS.find((one) => one.value === athlete.level)?.label;
  return (
    <li>
      <Link className="athlete-row" to={arenaPath.athlete(athlete.username)}>
        <span className="athlete-row__photo" aria-hidden="true">
          <PassportPicture
            src={athlete.photoUrl}
            fallback={<span>{initials(athlete.displayName)}</span>}
          />
        </span>
        <span className="athlete-row__words">
          <strong dir="auto">{athlete.displayName}</strong>
          <span className="athlete-row__does" dir="auto">
            {what.filter(Boolean).join(" · ")}
          </span>
          {where || level ? (
            <small dir="auto">{[where, level].filter(Boolean).join(" · ")}</small>
          ) : null}
          {athlete.openToOpportunities ? (
            <span className="athlete-row__open">Open to opportunities</span>
          ) : null}
        </span>
        <ChevronRight className="athlete-row__go" aria-hidden="true" size={20} />
      </Link>
    </li>
  );
}
