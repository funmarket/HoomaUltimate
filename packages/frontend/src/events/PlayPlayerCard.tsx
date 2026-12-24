import { createProfileApi } from "../profile-api";
import { useVisibleSportingRead } from "../officiating/use-visible-sporting-read";
import { useHoomaTranslation } from "@hooma/ui";
import { useMemo, type ReactNode } from "react";
import { UserAvatar } from "@hooma/ui/media";
import { YellowCardIcon } from "@hooma/ui/cards";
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
  /**
   * Set only on the signed-in user's own listing: replaces Invite / Offer with the two independent
   * availability rows. Each press persists that one intention; the card changes only from saved state.
   */
  ownership?:
    | { busy: boolean; onSetIntention: (intention: PlayIntention, active: boolean) => void }
    | undefined;
};

export type PlayIntention = "game" | "team";

function IntentionRow({
  intention,
  active,
  busy,
  onSet,
}: {
  intention: PlayIntention;
  active: boolean;
  busy: boolean;
  onSet: (intention: PlayIntention, active: boolean) => void;
}) {
  const { t } = useHoomaTranslation("play");
  const label = t(intention === "game" ? "findGame" : "findTeam");
  return (
    <div
      className={`play-intent play-intent--${intention}`}
      role="group"
      aria-label={label}
      data-active={active ? "true" : "false"}
    >
      <span className="play-intent__label">{label}</span>
      <button
        className="play-intent__button"
        type="button"
        aria-label={t("turnOn", { label })}
        disabled={active || busy}
        onClick={() => onSet(intention, true)}
      >
        +
      </button>
      <button
        className="play-intent__button"
        type="button"
        aria-label={t("turnOff", { label })}
        disabled={!active || busy}
        onClick={() => onSet(intention, false)}
      >
        −
      </button>
    </div>
  );
}

const keepPlayerRecordsCurrent = () => true;

export function PlayPlayerCard({
  listing,
  onInvite,
  onHire,
  onOpenProfile,
  actionDisabled = false,
  ownership,
}: PlayPlayerCardProps) {
  const { t, language } = useHoomaTranslation("play");
  const { transport } = useHoomaFrontend();
  const load = useMemo(
    () => (ownership ? createProfileApi(transport).playerMatchRecords : null),
    [Boolean(ownership), transport],
  );
  const playerRecords = useVisibleSportingRead(load, keepPlayerRecordsCurrent);
  const presentation = listing.presentation;
  if (!presentation) return null;

  const { lookingForGame, lookingForTeam } = listing;
  const intentionSummary = new Intl.ListFormat(language, { type: "conjunction" }).format([
    ...(lookingForGame ? [t("intentionGame")] : []),
    ...(lookingForTeam ? [t("intentionTeam")] : []),
  ]);
  const profileHref = `/profile/${encodeURIComponent(presentation.username)}`;
  const updatedLabel = new Intl.DateTimeFormat(language, {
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
          {lookingForGame ? (
            <span className="play-looking-badge play-looking-badge--game">
              <i aria-hidden="true" />
              {t("lookingGame")}
            </span>
          ) : null}
          {lookingForTeam ? (
            <span className="play-looking-badge play-looking-badge--team">
              <i aria-hidden="true" />
              {t("lookingTeam")}
            </span>
          ) : null}
          {!lookingForGame && !lookingForTeam ? (
            <span className="play-looking-badge play-looking-badge--neutral">
              <i aria-hidden="true" />
              {t("card")}
            </span>
          ) : null}
        </span>
      </span>
    </>
  );

  return (
    <article
      className={`play-player-card${ownership ? " play-player-card--own" : ""}`}
      aria-label={
        intentionSummary
          ? t("lookingDescription", { name: presentation.displayName, interest: intentionSummary })
          : presentation.displayName
      }
    >
      {onOpenProfile ? (
        <button
          type="button"
          className="play-player-card__profile-link"
          aria-haspopup="dialog"
          aria-label={t("openUserCard", { name: presentation.displayName })}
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
          aria-label={t("openPlayerProfile", { name: presentation.displayName })}
        >
          {identity}
        </a>
      )}

      {!ownership && (lookingForGame || lookingForTeam) ? (
        <div className="play-player-card__actions">
          {lookingForGame ? (
            <button
              className="play-player-card__action play-player-card__action--invite"
              type="button"
              disabled={actionDisabled}
              onClick={() => onInvite?.(listing)}
            >
              {t("invite")}
            </button>
          ) : null}
          {lookingForTeam ? (
            <button
              className="play-player-card__action play-player-card__action--offer"
              type="button"
              disabled={actionDisabled}
              onClick={() => onHire?.(listing)}
            >
              {t("offerSpot")}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="play-player-card__facts">
        <span className="play-player-card__attendance">
          <FactIcon>
            <path d="M7 8h10a4 4 0 0 1 4 4v1.5a2.5 2.5 0 0 1-4.3 1.7L15 14H9l-1.7 1.2A2.5 2.5 0 0 1 3 13.5V12a4 4 0 0 1 4-4Z" />
            <path d="M8 11v2M7 12h2M16 11.5h.01M18 12.5h.01" />
          </FactIcon>
          {listing.attendance.rate !== null
            ? t("attendanceRecord", {
                rate: Math.round(listing.attendance.rate * 100),
                games: listing.attendance.recorded,
              })
            : t("recordMissing")}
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
            {t("noShowWarning")}
          </span>
        ) : null}
      </div>

      {playerRecords?.trackedMatches ? (
        <p className="play-player-card__meta">
          {playerRecords.goals} goals · {playerRecords.assists} assists
          {playerRecords.liveMatches ? " · live" : ""}
        </p>
      ) : null}
      {ownership ? (
        <div className="play-player-card__intents">
          <IntentionRow
            intention="game"
            active={lookingForGame}
            busy={ownership.busy}
            onSet={ownership.onSetIntention}
          />
          <IntentionRow
            intention="team"
            active={lookingForTeam}
            busy={ownership.busy}
            onSet={ownership.onSetIntention}
          />
        </div>
      ) : null}
    </article>
  );
}
