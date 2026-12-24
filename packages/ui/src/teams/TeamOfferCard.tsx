import type { ReactNode } from "react";
import { TeamBadge } from "./TeamMedia.js";

export interface TeamOfferCardProps {
  readonly teamName: string;
  readonly badgeUrl?: string | null | undefined;
  readonly message?: string | null | undefined;
  /** Action row: buttons styled by the card. */
  readonly children?: ReactNode;
}

/** A Team's offer of a spot: crest on the shared artwork, who is asking, then the answer. */
export function TeamOfferCard({ teamName, badgeUrl, message, children }: TeamOfferCardProps) {
  return (
    <article className="team-offer-card">
      <div className="team-offer-card__head">
        <TeamBadge name={teamName} src={badgeUrl} className="team-offer-card__badge" />
        <div className="team-offer-card__copy">
          <span className="team-offer-card__eyebrow">Team offer</span>
          <strong>{teamName} wants you</strong>
          <span>They offered you a spot on their Team.</span>
        </div>
      </div>
      {message ? <p className="team-offer-card__message">“{message}”</p> : null}
      {children ? <div className="team-offer-card__actions">{children}</div> : null}
    </article>
  );
}
