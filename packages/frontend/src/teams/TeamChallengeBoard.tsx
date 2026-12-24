import { useState } from "react";
import type { TeamChallengeSummary, createHoomaApi } from "../api";
import { TeamChallengeCard, type TeamChallengeAction } from "./TeamChallengeCard";
import { useTeamsText } from "./use-teams-text";

type TeamApi = ReturnType<typeof createHoomaApi>["teams"];

/** Challenges received and sent, for the people who may answer or withdraw them. */
export function TeamChallengeBoard({
  api,
  incoming,
  outgoing,
  sentFirst = false,
  onRun,
}: {
  readonly api: Pick<TeamApi, "acceptChallenge" | "declineChallenge" | "cancelChallenge">;
  readonly incoming: readonly TeamChallengeSummary[];
  readonly outgoing: readonly TeamChallengeSummary[];
  readonly sentFirst?: boolean;
  readonly onRun: (
    action: () => Promise<unknown>,
    success: string,
    refreshTeam?: boolean,
  ) => Promise<void>;
}) {
  const t = useTeamsText();
  const [actingId, setActingId] = useState("");

  async function act(id: string, action: TeamChallengeAction) {
    const [run, success] = {
      accept: [api.acceptChallenge, t("challengeAcceptedNotice")] as const,
      decline: [api.declineChallenge, t("challengeDeclinedNotice")] as const,
      cancel: [api.cancelChallenge, t("challengeCancelledNotice")] as const,
    }[action];
    setActingId(id);
    try {
      await onRun(() => run(id), success, false);
    } finally {
      setActingId("");
    }
  }

  const received = {
    title: t("challengesReceived"),
    empty: t("challengesReceivedEmpty"),
    rows: incoming,
    actions: ["accept", "decline"] as const,
  };
  const sent = {
    title: t("challengesSent"),
    empty: t("challengesSentEmpty"),
    rows: outgoing,
    actions: ["cancel"] as const,
  };
  return (
    <div className="challenge-board">
      {(sentFirst ? [sent, received] : [received, sent]).map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3>{group.title}</h3>
          {group.rows.length ? (
            <div className="challenge-list">
              {group.rows.map((challenge) => (
                <TeamChallengeCard
                  key={challenge.id}
                  challenge={challenge}
                  actions={group.actions}
                  busy={actingId === challenge.id}
                  onAction={(action) => void act(challenge.id, action)}
                  href={`/teams/challenges/${encodeURIComponent(challenge.id)}`}
                />
              ))}
            </div>
          ) : (
            <p className="muted">{group.empty}</p>
          )}
        </section>
      ))}
    </div>
  );
}
