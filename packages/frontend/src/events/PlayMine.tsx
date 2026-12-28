import type { PublicEvent } from "@hooma/contracts/events";
import { useHoomaTranslation } from "@hooma/ui";
import { useCallback, useState, type ReactNode } from "react";
import { TeamGameGuestInvitesPanel } from "../teams/TeamGameGuestInvitesPanel";
import { TeamOffersPanel } from "../teams/TeamOffersPanel";
import { EventInvitesPanel } from "./EventInvitesPanel";

type MineTab = "upcoming" | "past" | "invites";

/** Your own Play board: your player record, then one list at a time. */
export function PlayMine({
  upcoming,
  past,
  renderGame,
  loading,
  error,
  onRetry,
  hasMore,
  onLoadMore,
  onOpenRecord,
}: {
  upcoming: PublicEvent[];
  past: PublicEvent[];
  renderGame: (game: PublicEvent, isPast: boolean) => ReactNode;
  loading: boolean;
  error: string;
  onRetry: () => void;
  hasMore: boolean;
  onLoadMore: () => void;
  onOpenRecord?: (() => void) | undefined;
}) {
  const { t } = useHoomaTranslation("play");
  const [tab, setTab] = useState<MineTab>("upcoming");
  // Each invitation panel reports what it holds, so the tab can say something is waiting.
  const [counts, setCounts] = useState<{ event?: number; team?: number; guest?: number }>({});
  const onEventCount = useCallback(
    (event: number) => setCounts((current) => ({ ...current, event })),
    [],
  );
  const onTeamCount = useCallback(
    (team: number) => setCounts((current) => ({ ...current, team })),
    [],
  );
  const onGuestCount = useCallback(
    (guest: number) => setCounts((current) => ({ ...current, guest })),
    [],
  );
  const waiting = Boolean(counts.event || counts.team || counts.guest);
  const nothingWaiting = counts.event === 0 && counts.team === 0 && counts.guest === 0;
  const games = tab === "past" ? past : upcoming;

  const tabButton = (value: MineTab, label: string, marked = false) => (
    <button
      type="button"
      role="tab"
      className={`play-view-tab${tab === value ? " is-active" : ""}`}
      aria-selected={tab === value}
      aria-label={marked ? t("invitesWaiting") : undefined}
      onClick={() => setTab(value)}
    >
      {label}
      {marked ? <i className="play-mine-tabs__dot" aria-hidden="true" /> : null}
    </button>
  );

  return (
    <>
      {onOpenRecord ? (
        <button type="button" className="play-record" onClick={onOpenRecord}>
          <span>{t("playerRecord")}</span>
          <span className="play-record__chevron" aria-hidden="true">
            ›
          </span>
        </button>
      ) : null}
      <div className="play-mine-tabs" role="tablist" aria-label={t("mine")}>
        {tabButton("upcoming", t("upcoming"))}
        {tabButton("past", t("past"))}
        {tabButton("invites", t("invites"), waiting)}
      </div>
      {tab === "invites" ? null : (
        <div className="play-section" role="tabpanel">
          {error ? (
            <p className="error" role="alert">
              {error}{" "}
              <button type="button" onClick={onRetry}>
                {t("retry")}
              </button>
            </p>
          ) : null}
          {loading ? <p className="play-mine-empty">{t("loadingGames")}</p> : null}
          {games.length ? (
            <div className="play-match-list">
              {games.map((game) => renderGame(game, tab === "past"))}
            </div>
          ) : !error && !loading ? (
            <p className="play-mine-empty">{t(tab === "past" ? "playAgainEmpty" : "emptyMine")}</p>
          ) : null}
          {hasMore ? (
            <button type="button" disabled={loading} onClick={onLoadMore}>
              {t("loadMore")}
            </button>
          ) : null}
        </div>
      )}
      {/* Always mounted: the panels load with Mine so the tab can be marked before it is opened. */}
      {/* The layout class sits inside: on the hidden element its display would win over `hidden`. */}
      <div role="tabpanel" hidden={tab !== "invites"}>
        <div className="play-section">
          <EventInvitesPanel onCount={onEventCount} />
          <TeamOffersPanel onCount={onTeamCount} />
          <TeamGameGuestInvitesPanel onCount={onGuestCount} />
          {nothingWaiting ? <p className="play-mine-empty">{t("noInvites")}</p> : null}
        </div>
      </div>
    </>
  );
}
