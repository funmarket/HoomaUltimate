import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { ArenaLiveChallenge } from "@hooma/contracts/arena-live";
import type { ArenaSide } from "@hooma/contracts/arena-vote";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { shortName } from "../athlete-name";
import { agreedText, whenText } from "../challenges/arena-challenge-text";
import { ChallengeRules } from "../challenges/WrittenRules";
import { ChallengePoster } from "../challenges/ChallengePoster";
import { PosterCard } from "../challenges/PosterCard";
import type { MeResponse } from "@hooma/contracts";
import { DuelWinner } from "../challenges/DuelWinner";
import { PersonButton } from "../PersonButton";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import type { ArenaLiveApi } from "./arena-live-api";
import { CrowdReveal } from "./CrowdReveal";
import { CrowdVote } from "./CrowdVote";
import { LiveFeed } from "./LiveFeed";
import { Reactions } from "./Reactions";
import { useLiveChallenge } from "./use-live-challenge";
import "./live-event.css";

/** One public challenge, watched by anyone: the athletes' own streams and the hidden vote. */
export function LiveEvent({
  api,
  id,
  me,
}: {
  readonly me: MeResponse | null;
  readonly api: ArenaLiveApi;
  readonly id: string;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const address = arenaPath.live(id);
  const live = useLiveChallenge(api, id, me?.presentation.username);
  const { view } = live;
  const [revealing, close] = useReveal(view);
  if (!view)
    return (
      <p className="arena-canvas arena-note" role={live.error ? "alert" : "status"}>
        {live.error || "Loading…"}
      </p>
    );
  const winner = view.winner && (view.winner === "CHALLENGER" ? view.challenger : view.challenged);
  if (view.resolution)
    return (
      <>
        {revealing ? <CrowdReveal challenge={decided(view)} onClose={close} /> : null}
        <PosterCard challenge={decided(view)}>
          {winner ? <DuelWinner winner={winner} me={me} address={address} /> : null}
        </PosterCard>
      </>
    );

  const { vote } = view;
  const signInHref = me ? null : authenticationHref(address);
  return (
    <article className="live-event" aria-label={agreedText(view)}>
      <header className="live-event__title">
        <span>
          HOOMA <strong>ARENA</strong>
        </span>
        {view.streams.length ? <span className="live-badge">LIVE</span> : null}
      </header>
      <div className="live-event__matchup">
        <Person athlete={view.challenger} role="CHALLENGER" />
        <span aria-label="against">VS</span>
        <Person athlete={view.challenged} role="CHALLENGED" />
      </div>
      <p className="live-event__agreed">{agreedText(view)}</p>
      <ChallengeRules {...view} />
      <Feeds api={api} view={view} mayReport={Boolean(me) && !live.takesPart} />
      {vote ? (
        <CrowdVote
          vote={vote}
          names={{ CHALLENGER: shortName(view.challenger), CHALLENGED: shortName(view.challenged) }}
          choice={live.choice}
          refusal={live.refusal}
          support={live.support}
          signInHref={signInHref}
        />
      ) : (
        <p className="live-event__note">
          Voting opens when they are both live.
          {view.startsAt ? ` It starts ${whenText(view.startsAt)}.` : ""}
        </p>
      )}
      {vote?.open ? <Reactions /> : null}
      {vote ? (
        <p className="live-event__note">
          Everyone sees the votes at the same moment, when voting closes.
        </p>
      ) : null}
      {live.takesPart ? (
        <div className="arena-actions">
          <Link className="arena-quiet" to={arenaPath.challenges(id)}>
            Open your challenge
          </Link>
        </div>
      ) : null}
    </article>
  );
}

function Person({
  athlete,
  role,
}: {
  readonly athlete: ArenaLiveChallenge["challenger"];
  readonly role: ArenaSide;
}) {
  return (
    <div data-role={role}>
      <PersonButton person={athlete}>
        <GladiatorFace athlete={athlete} />
      </PersonButton>
      <b dir="auto">{shortName(athlete)}</b>
    </div>
  );
}

function Feeds({
  api,
  view,
  mayReport,
}: {
  readonly api: ArenaLiveApi;
  readonly view: ArenaLiveChallenge;
  readonly mayReport: boolean;
}) {
  const { streams, hiddenStreams } = view;
  const [first, second] = streams;
  if (!first && !hiddenStreams.length)
    return (
      <ChallengePoster left={view.challenger} right={view.challenged} label="Nobody is live yet" />
    );
  const name = (role: ArenaSide) =>
    shortName(role === "CHALLENGER" ? view.challenger : view.challenged);
  const report = (role: ArenaSide) => (mayReport ? () => api.report(view.id, role) : null);
  // Both named the same address: one camera shows them both.
  if (first && second && first.provider === second.provider && first.ref === second.ref)
    return (
      <LiveFeed
        key={first.ref}
        stream={first}
        side="BOTH"
        name={`${name("CHALLENGER")} and ${name("CHALLENGED")}`}
        report={report(first.role)}
      />
    );
  return (["CHALLENGER", "CHALLENGED"] as const).map((role) => {
    const stream = streams.find((one) => one.role === role);
    if (stream)
      return (
        <LiveFeed
          key={`${role}-${stream.ref}`}
          stream={stream}
          side={role}
          name={name(role)}
          report={report(role)}
        />
      );
    return (
      <p key={role} className="live-event__note">
        {hiddenStreams.includes(role)
          ? `${name(role)}'s video is hidden after reports. The vote goes on.`
          : `${name(role)} isn't live yet.`}
      </p>
    );
  });
}

/** The same challenge as the public results show it. */
const decided = (view: ArenaLiveChallenge) => ({
  id: view.id,
  ruleSet: view.ruleSet,
  amount: view.amount,
  title: view.title,
  winRule: view.winRule,
  rules: view.rules,
  decidedBy: "CROWD" as const,
  state: "COMPLETED" as const,
  startsAt: view.startsAt,
  challenger: view.challenger,
  challenged: view.challenged,
  resolution: view.resolution,
  winner: view.winner,
  result: null,
  tally: view.vote?.tally ?? null,
});

/** The reveal is for those who were watching when it was decided, once. */
function useReveal(view: ArenaLiveChallenge | null) {
  const [revealing, setRevealing] = useState(false);
  const undecided = useRef(false);
  const settled = Boolean(view?.resolution);
  const counted = view?.resolution === "CROWD_VOTE";
  useEffect(() => {
    if (!view) return;
    if (!settled) undecided.current = true;
    else if (undecided.current) {
      undecided.current = false;
      setRevealing(counted);
    }
  }, [view, settled, counted]);
  return [revealing, () => setRevealing(false)] as const;
}
