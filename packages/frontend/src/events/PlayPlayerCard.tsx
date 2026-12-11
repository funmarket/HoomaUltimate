import { UserAvatar, YellowCardIcon } from "@hooma/ui";
import { useHoomaFrontend } from "../context";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import type { PublicPlayPlayerListing } from "./play-api";

type PlayPlayerCardProps = {
  listing: PublicPlayPlayerListing;
  onInvite?: (listing: PublicPlayPlayerListing) => void;
  onHire?: (listing: PublicPlayPlayerListing) => void;
  onOpenProfile?: ((username: string) => void) | undefined;
  actionDisabled?: boolean;
};

export function PlayPlayerCard({
  listing,
  onInvite,
  onHire,
  onOpenProfile,
  actionDisabled = false,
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

      <button
        className={`play-player-card__action play-player-card__action--${lookingForGame ? "invite" : "offer"}`}
        type="button"
        disabled={actionDisabled}
        onClick={() => (lookingForGame ? onInvite?.(listing) : onHire?.(listing))}
      >
        {lookingForGame ? "Invite" : "Offer a spot"}
      </button>

      <div className="play-player-card__facts">
        <span className="play-player-card__attendance">
          {listing.attendance.rate !== null
            ? `Attendance ${Math.round(listing.attendance.rate * 100)}% · ${listing.attendance.recorded} games`
            : "Not enough games recorded"}
        </span>
        {listing.pitchYellowCard ? (
          <span className="play-player-card__yellow-card">
            <YellowCardIcon size={18} />
            Yellow card · Previous no-show
          </span>
        ) : null}
        <span className="play-player-card__updated">{updatedLabel}</span>
      </div>
    </article>
  );
}
