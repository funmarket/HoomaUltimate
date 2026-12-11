import type { ReactNode } from "react";
import { UserAvatar, YellowCardIcon } from "@hooma/ui";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { PublicPlayPlayerListing } from "./play-api";

/** Decorative footer icons; they inherit the footer ink and stay hidden from assistive tech. */
function FactIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

type PlayPlayerCardProps = {
  listing: PublicPlayPlayerListing;
  onInvite?: (listing: PublicPlayPlayerListing) => void;
  onHire?: (listing: PublicPlayPlayerListing) => void;
  onOpenProfile?: ((username: string) => void) | undefined;
  actionDisabled?: boolean;
  /** Set only on the signed-in user's own listing: replaces Invite / Offer with Update and Remove. */
  ownership?: { busy: boolean; onUpdate: () => void; onRemove: () => void } | undefined;
};

export function PlayPlayerCard({
  listing,
  onInvite,
  onHire,
  onOpenProfile,
  actionDisabled = false,
  ownership,
}: PlayPlayerCardProps) {
  const { transport } = useHoomaFrontend();
  const presentation = listing.presentation;
  if (!presentation) return null;

  const lookingForGame = listing.lookingFor === "GAME";
  const profileHref = `/profile/${encodeURIComponent(presentation.username)}`;
  const updatedLabel = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(listing.updatedAt));
  const identity = (
    <>
      <span className="play-player-card__portrait" aria-hidden="true">
        <UserAvatar
          src={resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl)}
          displayName={presentation.displayName}
        />
      </span>

      <span className="play-player-card__identity">
        <strong>{presentation.displayName}</strong>
        <small>@{presentation.username}</small>
        <span className="play-player-card__meta">
          <span className="play-looking-badge">
            <i aria-hidden="true" />
            {lookingForGame ? "Looking for a game" : "Looking for a team"}
          </span>
        </span>
      </span>
    </>
  );

  return (
    <article
      className={`play-player-card play-player-card--${lookingForGame ? "game" : "team"}`}
      aria-label={`${presentation.displayName}, looking for ${lookingForGame ? "a game" : "a team"}`}
    >
      {onOpenProfile ? (
        <button
          type="button"
          className="play-player-card__profile-link"
          aria-haspopup="dialog"
          aria-label={`Open ${presentation.displayName}'s User Card`}
          onClick={(event) => {
            event.currentTarget.focus();
            onOpenProfile(presentation.username);
          }}
        >
          {identity}
        </button>
      ) : (
        <a
          className="play-player-card__profile-link"
          href={profileHref}
          aria-label={`Open ${presentation.displayName}'s player profile`}
        >
          {identity}
        </a>
      )}

      {ownership ? (
        <div className="play-player-card__own-actions">
          <button
            className="play-player-card__action play-player-card__action--update"
            type="button"
            onClick={ownership.onUpdate}
          >
            Update
          </button>
          <button
            className="play-player-card__action play-player-card__action--remove"
            type="button"
            disabled={ownership.busy}
            onClick={ownership.onRemove}
          >
            Remove
          </button>
        </div>
      ) : (
        <button
          className={`play-player-card__action play-player-card__action--${lookingForGame ? "invite" : "offer"}`}
          type="button"
          disabled={actionDisabled}
          onClick={() => (lookingForGame ? onInvite?.(listing) : onHire?.(listing))}
        >
          {lookingForGame ? "Invite" : "Offer a spot"}
        </button>
      )}

      <div className="play-player-card__facts">
        <span className="play-player-card__attendance">
          <FactIcon>
            <path d="M7 8h10a4 4 0 0 1 4 4v1.5a2.5 2.5 0 0 1-4.3 1.7L15 14H9l-1.7 1.2A2.5 2.5 0 0 1 3 13.5V12a4 4 0 0 1 4-4Z" />
            <path d="M8 11v2M7 12h2M16 11.5h.01M18 12.5h.01" />
          </FactIcon>
          {listing.attendance.rate !== null
            ? `Attendance ${Math.round(listing.attendance.rate * 100)}% · ${listing.attendance.recorded} games`
            : "Not enough games recorded"}
        </span>
        <span className="play-player-card__updated">
          <FactIcon>
            <rect x="4" y="5" width="16" height="15" rx="2" />
            <path d="M8 3v4M16 3v4M4 10h16" />
          </FactIcon>
          {updatedLabel}
        </span>
        {listing.pitchYellowCard ? (
          <span className="play-player-card__yellow-card">
            <YellowCardIcon size={18} />
            Yellow card · Previous no-show
          </span>
        ) : null}
      </div>
    </article>
  );
}
