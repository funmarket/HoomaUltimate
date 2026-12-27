import { Link } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { arenaPath } from "../arena/arena-path";
import { useHoomaFrontend } from "../context";

/** The page's name and the way to one's own Athlete Passport; a guest signs in first. */
export function AthletesHubTitle({ me }: { readonly me: MeResponse | null }) {
  const { authenticationHref } = useHoomaFrontend();
  const signIn = me ? null : authenticationHref("/athletes");
  return (
    <header className="athletes-hub-title">
      <h1>Athletes</h1>
      {me ? (
        <Link
          className="athletes-hub-title__passport"
          to={arenaPath.athlete(me.presentation.username)}
        >
          My Passport ›
        </Link>
      ) : signIn ? (
        <a className="athletes-hub-title__passport" href={signIn}>
          My Passport ›
        </a>
      ) : null}
    </header>
  );
}
