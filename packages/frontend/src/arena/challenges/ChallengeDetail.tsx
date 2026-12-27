import { Link } from "react-router-dom";
import { arenaPath } from "../arena-path";
import { athleteName } from "../athlete-name";
import { challengeRule, whenText } from "./arena-challenge-text";
import { bothTakePart, type OwnChallenge } from "./own-challenge";
import { HeadToHead } from "./HeadToHead";

/** Everything agreed about one challenge, and what the two have done before. */
export function ChallengeDetail(own: OwnChallenge) {
  const { api, challenge, busy, perform } = own;
  const { status, visibility } = challenge;
  const [viewer, opponent] =
    challenge.viewerRole === "CHALLENGER"
      ? [challenge.challenger, challenge.challenged]
      : [challenge.challenged, challenge.challenger];
  return (
    <div className="arena-challenge-detail">
      <dl className="arena-rivalry-record">
        <div>
          <dt>Who wins</dt>
          <dd>{challengeRule(challenge.ruleSet)}</dd>
        </div>
        <div>
          <dt>When and where</dt>
          <dd dir="auto">{whenText(challenge)}</dd>
        </div>
        <div>
          <dt>Who can see it</dt>
          <dd>
            {visibility !== "PUBLIC"
              ? "Only you two"
              : status === "PENDING"
                ? "Everyone, once accepted"
                : "Everyone, without time and place"}
          </dd>
        </div>
      </dl>
      {visibility === "PUBLIC" && ["ACCEPTED", "RESULT_PENDING", "COMPLETED"].includes(status) ? (
        <Link className="hooma-solid-action" to={arenaPath.live(challenge.id)}>
          {status === "ACCEPTED" ? "Go live" : "Watch"}
        </Link>
      ) : null}
      {visibility === "PUBLIC" ? (
        <button
          type="button"
          className="hooma-touch-action"
          disabled={busy}
          onClick={() =>
            perform(
              () => api.transition(challenge.id, "make-private"),
              "Only you two see this challenge now.",
            )
          }
        >
          Keep it between us
        </button>
      ) : null}
      {!bothTakePart(challenge) && ["ACCEPTED", "RESULT_PENDING"].includes(status) ? (
        <p role="status">Paused until you both have this sport in your Arena sports again.</p>
      ) : null}
      {status === "DISPUTED" ? (
        <p role="status">The two results differ. A HOOMA admin looks at the photos and decides.</p>
      ) : null}
      {status === "COMPLETED" && !challenge.crowdWinner ? (
        <HeadToHead {...own} opponent={opponent.username} />
      ) : null}
      {status === "PENDING" ? (
        <p>Open until {new Date(challenge.expiresAt).toLocaleDateString()}</p>
      ) : null}
      <p>
        Opponent: {athleteName(opponent)} · @{opponent.username}
      </p>
      {viewer.enrolled ? null : (
        <p className="muted">
          This sport is not in <Link to={arenaPath.athlete(viewer.username)}>your Passport</Link>,
          so challenge actions are paused.
        </p>
      )}
    </div>
  );
}
