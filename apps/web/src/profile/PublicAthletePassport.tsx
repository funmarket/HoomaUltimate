import { Link } from "react-router-dom";
import { arenaPath, usePublishedPassports } from "@hooma/frontend/profile";

/** The way to this member's Athlete Passport, shown only while they keep it published. */
export function PublicAthletePassport({ username }: { readonly username: string }) {
  const published = usePublishedPassports([username]);
  return published.has(username.toLowerCase()) ? (
    <Link className="profile-context-link" to={arenaPath.athlete(username)}>
      Athlete Passport <span aria-hidden="true">›</span>
    </Link>
  ) : null;
}
