import { FOOTBALL_FORMATS, footballFormatLabel } from "@hooma/contracts";
import { TeamMatchCard } from "@hooma/ui/team";
import type { ReactNode } from "react";
import type { TeamChallengeSummary } from "../api";
import { friendlyDate } from "./team-format";
import { useTeamsText } from "./use-teams-text";

export type TeamChallengeAction = "accept" | "decline" | "cancel";

const STATUS = {
  PENDING: { text: "challengePending", tone: "gold" },
  ACCEPTED: { text: "challengeAccepted", tone: "accent" },
  DECLINED: { text: "challengeDeclined", tone: "neutral" },
  CANCELLED: { text: "challengeCancelled", tone: "neutral" },
} as const;

/** The one challenge card: Team requests, the Coach Control Room and a challenge's own page. */
export function TeamChallengeCard({
  challenge,
  eyebrow,
  actions = [],
  busy = false,
  onAction,
  href,
  children,
}: {
  readonly challenge: TeamChallengeSummary;
  readonly eyebrow?: string;
  /** What this viewer may do; offered only while the challenge is pending. */
  readonly actions?: readonly TeamChallengeAction[];
  readonly busy?: boolean;
  readonly onAction?: (action: TeamChallengeAction) => void;
  /** The challenge's own page, when the card is not already on it. */
  readonly href?: string;
  readonly children?: ReactNode;
}) {
  const t = useTeamsText();
  const status = STATUS[challenge.status];
  const format = FOOTBALL_FORMATS.find((candidate) => candidate === challenge.format);
  const labels = {
    accept: t("challengeAccept"),
    decline: t("challengeDecline"),
    cancel: t("challengeCancel"),
  };
  const offered = challenge.status === "PENDING" ? actions : [];
  const hasActions = offered.length || href || challenge.place || children;
  return (
    <TeamMatchCard
      {...(eyebrow ? { eyebrow } : {})}
      statusLabel={t(status.text)}
      statusTone={status.tone}
      home={challenge.challengerTeam}
      away={challenge.challengedTeam}
      dateLabel={challenge.proposedAt ? friendlyDate(challenge.proposedAt) : t("timeLater")}
      formatLabel={format ? footballFormatLabel(format) : null}
      venue={challenge.place?.name || challenge.venueName || challenge.address || t("placeLater")}
      message={challenge.message}
    >
      {hasActions ? (
        <>
          {offered.map((action) => (
            <button
              key={action}
              type="button"
              disabled={busy}
              {...(action === "accept"
                ? { className: "primary" }
                : { "data-light-action": "danger" })}
              onClick={() => onAction?.(action)}
            >
              {labels[action]}
            </button>
          ))}
          {challenge.place ? (
            <a href={`/pitch/${encodeURIComponent(challenge.place.id)}`}>{t("viewPitch")}</a>
          ) : null}
          {href ? <a href={href}>{t("challengeOpen")}</a> : null}
          {children}
        </>
      ) : null}
    </TeamMatchCard>
  );
}
