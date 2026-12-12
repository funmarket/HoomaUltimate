import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { ReactNode } from "react";
import type {
  GamerChallengeParticipant,
  GamerChallengeStatus,
  GamerGame,
} from "@hooma/contracts/gamers";
import "./gamer-match-card.css";

type MatchParticipant = {
  readonly displayName: string;
  readonly photoUrl: string | null;
  readonly primaryName: string;
  readonly secondaryName: string;
};

function MatchCardParticipant({
  label,
  participant,
}: {
  readonly label: string;
  readonly participant: MatchParticipant;
}) {
  const { transport } = useHoomaFrontend();
  const fallback = participant.displayName.slice(0, 1).toUpperCase();
  return (
    <div className="gamer-match-participant">
      <div className="gamer-match-avatar">
        {participant.photoUrl ? (
          <img
            src={resolveCanonicalUserPhotoUrl(participant.photoUrl, transport.baseUrl) ?? undefined}
            alt={`${participant.displayName} profile`}
          />
        ) : (
          <span aria-hidden="true">{fallback}</span>
        )}
      </div>
      <div className="gamer-match-participant-copy">
        <small>{label}</small>
        <strong>{participant.primaryName}</strong>
        <span>{participant.secondaryName}</span>
      </div>
    </div>
  );
}

export function GamerMatchCard({
  status,
  challenger,
  challenged,
  label,
  game,
  compact = false,
  actions,
  showAcceptedNote = false,
}: {
  readonly status: GamerChallengeStatus;
  readonly challenger: GamerChallengeParticipant;
  readonly challenged: GamerChallengeParticipant;
  readonly label: string;
  readonly game?: Pick<GamerGame, "slug" | "name">;
  readonly compact?: boolean;
  readonly actions?: ReactNode;
  readonly showAcceptedNote?: boolean;
}) {
  function present(participant: GamerChallengeParticipant): MatchParticipant {
    return {
      ...participant.presentation,
      primaryName: participant.presentation.displayName,
      secondaryName: participant.handle,
    };
  }

  return (
    <MatchVersusCard
      className={`status-${status.toLowerCase()}${compact ? " compact" : ""}`}
      label={label}
      status={status}
      challenger={present(challenger)}
      challenged={present(challenged)}
      detail={
        game ? (
          <a className="gamer-match-game" href={`/gamers/games/${encodeURIComponent(game.slug)}`}>
            GAME · {game.name}
          </a>
        ) : null
      }
    >
      {actions}
      {showAcceptedNote && status === "ACCEPTED" ? (
        <p className="gamer-match-note">
          Accepted challenge = canonical HOOMA Match Card. Gameplay happens in the external game.
        </p>
      ) : null}
    </MatchVersusCard>
  );
}

type SportingParticipant = Pick<MatchParticipant, "displayName" | "photoUrl"> & {
  readonly username: string;
  readonly nickname: string | null;
};

export function SportingChallengeCard({
  title,
  sport,
  status,
  challenger,
  challenged,
  result,
  actions,
}: {
  readonly title: string;
  readonly sport: string;
  readonly status: string;
  readonly challenger: SportingParticipant;
  readonly challenged: SportingParticipant;
  readonly result?: string;
  readonly actions?: ReactNode;
}) {
  function present(participant: SportingParticipant): MatchParticipant {
    return {
      ...participant,
      primaryName: participant.nickname?.trim() || participant.displayName,
      secondaryName: `@${participant.username}`,
    };
  }

  return (
    <MatchVersusCard
      className="sporting-challenge-card compact"
      label={title}
      status={status}
      challenger={present(challenger)}
      challenged={present(challenged)}
      detail={<p className="gamer-match-game">{sport}</p>}
    >
      {result ? <p className="gamer-match-note">{result}</p> : null}
      {actions}
    </MatchVersusCard>
  );
}

function MatchVersusCard({
  className,
  label,
  status,
  challenger,
  challenged,
  detail,
  children,
}: {
  readonly className: string;
  readonly label: string;
  readonly status: string;
  readonly challenger: MatchParticipant;
  readonly challenged: MatchParticipant;
  readonly detail?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <article className={`gamer-match-card ${className}`}>
      <div className="gamer-match-card-top">
        <span>{label}</span>
        <strong>{status}</strong>
      </div>
      {detail}
      <div className="gamer-match-versus">
        <MatchCardParticipant label="CHALLENGER" participant={challenger} />
        <b>VS</b>
        <MatchCardParticipant label="CHALLENGED" participant={challenged} />
      </div>
      {children}
    </article>
  );
}
