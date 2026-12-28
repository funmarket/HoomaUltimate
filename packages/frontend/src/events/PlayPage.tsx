import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import { PlayBlockedPrompt, type PlayBlock } from "./PlayBlockedPrompt";
import { useHoomaTranslation } from "@hooma/ui";
import { resolveCanonicalUserPhotoUrl } from "../user-photo";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { PlayPlayerAvailabilityInput } from "@hooma/contracts/play";
import { PickupMatchCard } from "@hooma/ui/play";
import { UserAvatar } from "@hooma/ui/media";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { PageBanner } from "../page-banner/PageBanner";
import { TeamOffersPanel } from "../teams/TeamOffersPanel";
import { createTeamOfferApi, type RecruitingTeam } from "../teams/team-offer-api";
import type { PublicEvent } from "./api";
import { EventInvitesPanel } from "./EventInvitesPanel";
import { TeamGameGuestInvitesPanel } from "../teams/TeamGameGuestInvitesPanel";
import {
  createPlayApi,
  type ManagedPlayEvent,
  type MyPlayPlayerListing,
  type PlayActionState,
  type PublicPlayPlayerListing,
} from "./play-api";
import { PlayPlayerCard, type PlayIntention } from "./PlayPlayerCard";
import { PlayRequestsPane } from "./PlayRequestsPane";
import { RefereeDirectory } from "./RefereeDirectory";
import { PlayAgainHistory } from "./PlayAgainHistory";
import { OpenMatchFilters } from "./OpenMatchFilters";
import { NO_MATCH_FILTERS, useOpenMatches } from "./use-open-matches";
import { whenLabel } from "./open-match-days";
import { usePlayKickoffClock } from "./usePlayKickoffClock";
import { PLAY_ORGANIZER_HISTORY_LIMIT } from "@hooma/contracts/events";

type PlayView = "games" | "players" | "requests" | "mine";

const emptySchedule: readonly PublicEvent[] = [];

const emptyActionState: PlayActionState = { teamOffers: [], eventInvites: [] };

function errorMessage(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}

export type PlayPlayerOverlayProps = {
  listing: PublicPlayPlayerListing;
  onClose: () => void;
  /** One entry per intention-dependent action available on this player (Invite, Offer a spot). */
  actions?: { label: string; run: () => void }[] | undefined;
};

export type PlayPersonOverlayProps = {
  presentation: NonNullable<PublicEvent["organiser"]> & { bio: null };
  onClose: () => void;
};

export function PlayPage({
  PlayerOverlay,
  PersonOverlay,
}: {
  PlayerOverlay?: ComponentType<PlayPlayerOverlayProps>;
  PersonOverlay?: ComponentType<PlayPersonOverlayProps>;
}) {
  const { t, language, ready } = useHoomaTranslation("play");
  const accountId = useIdentityScope();
  const [openPlayer, setOpenPlayer] = useState<{
    id: string;
    username: string;
    accountId: typeof accountId;
  } | null>(null);
  const { api, transport, authenticationHref, protectedError } = useHoomaFrontend();
  const playApi = useMemo(() => createPlayApi(transport), [transport]);
  const teamOfferApi = useMemo(() => createTeamOfferApi(transport), [transport]);
  const offerFormRef = useRef<HTMLFormElement>(null);
  const inviteFormRef = useRef<HTMLFormElement>(null);
  const [activeView, setActiveView] = useState<PlayView>("games");
  const [peopleView, setPeopleView] = useState<"players" | "referees">("players");
  const [organiser, setOrganiser] = useState<PublicEvent["organiser"]>();
  const [listings, setListings] = useState<PublicPlayPlayerListing[]>([]);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [myListing, setMyListing] = useState<MyPlayPlayerListing | null>(null);
  const [actionState, setActionState] = useState<PlayActionState>(emptyActionState);
  const [playersLoading, setPlayersLoading] = useState(true);
  const [accountLoading, setAccountLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [playersError, setPlayersError] = useState("");
  const [memberError, setMemberError] = useState("");
  const [notice, setNotice] = useState("");
  const [offerListing, setOfferListing] = useState<PublicPlayPlayerListing | null>(null);
  const [recruitingTeams, setRecruitingTeams] = useState<RecruitingTeam[]>([]);
  const [offerTeamId, setOfferTeamId] = useState("");
  const [offerMessage, setOfferMessage] = useState("");
  const [offerLoading, setOfferLoading] = useState(false);
  const [inviteListing, setInviteListing] = useState<PublicPlayPlayerListing | null>(null);
  const [managedEvents, setManagedEvents] = useState<ManagedPlayEvent[]>([]);
  const [mineGames, setMineGames] = useState<PublicEvent[]>([]);
  const [mineError, setMineError] = useState("");
  const [mineLoading, setMineLoading] = useState(false);
  const mineGeneration = useRef(0);
  const [mineNextCursor, setMineNextCursor] = useState<string | null>(null);
  const [inviteEventId, setInviteEventId] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
  /** Why an offer or invitation cannot go out, shown over the page where it was tapped. */
  const [blocked, setBlocked] = useState<PlayBlock | null>(null);

  const loadListings = useCallback(async () => {
    const page = await playApi.publicPlayerListings();
    setListings(page.items);
  }, [playApi]);

  const loadActionState = useCallback(async () => {
    setActionState(await playApi.actionState());
  }, [playApi]);

  const loadManagedEvents = useCallback(async () => {
    setManagedEvents(await playApi.managedEvents());
  }, [playApi]);

  /** Your own games: its own request, its own error, reloaded every time the tab opens. */
  const loadMineGames = useCallback(async () => {
    // Each load gets a generation; a response from an earlier account or a superseded load is dropped.
    const generation = ++mineGeneration.current;
    setMineError("");
    setMineLoading(true);
    try {
      const page = await playApi.mineEvents();
      if (generation !== mineGeneration.current) return;
      setMineGames(page.items);
      setMineNextCursor(page.nextCursor);
    } catch (reason) {
      if (generation !== mineGeneration.current) return;
      setMineError(playFailure(reason, "loadPlayError", protectedError));
    } finally {
      if (generation === mineGeneration.current) setMineLoading(false);
    }
  }, [playApi, protectedError]);

  // Any change of signed-in account (including sign-out) invalidates in-flight Mine loads and clears the list.
  const mineAccountId = me?.id ?? null;
  useEffect(() => {
    mineGeneration.current += 1;
    setMineGames([]);
    setMineError("");
    setMineLoading(false);
    setMineNextCursor(null);
  }, [mineAccountId]);

  async function loadMoreMineGames() {
    if (!mineNextCursor || mineLoading) return;
    const generation = mineGeneration.current;
    setMineLoading(true);
    setMineError("");
    try {
      const page = await playApi.mineEvents(mineNextCursor);
      if (generation !== mineGeneration.current) return;
      setMineGames((current) => [...current, ...page.items]);
      setMineNextCursor(page.nextCursor);
    } catch (reason) {
      if (generation !== mineGeneration.current) return;
      setMineError(playFailure(reason, "loadPlayError", protectedError));
    } finally {
      if (generation === mineGeneration.current) setMineLoading(false);
    }
  }

  useEffect(() => {
    setPlayersLoading(true);
    setPlayersError("");
    void loadListings()
      .catch((reason) => setPlayersError(errorMessage(reason, playText("loadPlayersError"))))
      .finally(() => setPlayersLoading(false));
  }, [loadListings]);

  useEffect(() => {
    let active = true;
    setAccountLoading(true);
    void api.identity
      .meOptional()
      .then((response) => {
        if (active) setMe(response);
      })
      .catch((reason) => {
        if (active) setMemberError(errorMessage(reason, playText("checkAccountError")));
      })
      .finally(() => {
        if (active) setAccountLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const {
    filters,
    setFilters,
    matches: events,
    calendar,
    nextCursor: eventsNextCursor,
    loading: eventsLoading,
    error: eventsError,
    loadMore: loadMoreMatches,
  } = useOpenMatches(playApi, { ready: !accountLoading, me }, (reason) =>
    playFailure(reason, "loadGamesError", protectedError),
  );
  const narrowed = Boolean(filters.day || filters.format || filters.community);

  useEffect(() => {
    if (!me) {
      setMyListing(null);
      setActionState(emptyActionState);
      setManagedEvents([]);
      return;
    }
    let active = true;
    setMemberError("");
    void Promise.all([playApi.myPlayerListing(), playApi.actionState(), playApi.managedEvents()])
      .then(([listing, currentActions, managed]) => {
        if (!active) return;
        setMyListing(listing);
        setActionState(currentActions);
        setManagedEvents(managed);
      })
      .catch((reason) => {
        if (active) setMemberError(playFailure(reason, "loadPlayError", protectedError));
      });
    return () => {
      active = false;
    };
  }, [me, playApi, protectedError]);

  useEffect(() => {
    if (!offerListing) return;
    offerFormRef.current?.scrollIntoView({ block: "nearest" });
    offerFormRef.current?.focus({ preventScroll: true });
  }, [offerListing]);

  useEffect(() => {
    if (!inviteListing) return;
    inviteFormRef.current?.scrollIntoView({ block: "nearest" });
    inviteFormRef.current?.focus({ preventScroll: true });
  }, [inviteListing]);

  /**
   * Persists only the given availability fields. The card and badges change only from the saved
   * response; on failure the last confirmed state stays and the existing error treatment shows.
   */
  async function setAvailability(input: PlayPlayerAvailabilityInput, success?: string) {
    setSaving(true);
    setMemberError("");
    setNotice("");
    try {
      setMyListing(await playApi.setPlayerAvailability(input));
      if (success) setNotice(success);
      await loadListings();
    } catch (reason) {
      setMemberError(playFailure(reason, "updateCardError", protectedError));
    } finally {
      setSaving(false);
    }
  }

  function setIntention(intention: PlayIntention, active: boolean) {
    void setAvailability(
      intention === "game" ? { lookingForGame: active } : { lookingForTeam: active },
    );
  }

  async function startHire(listing: PublicPlayPlayerListing) {
    if (accountLoading || offerLoading || inviteLoading) return;
    if (!me) {
      const href = authenticationHref("/play");
      if (href) window.location.href = href;
      return;
    }
    setMemberError("");
    setNotice("");
    setOfferLoading(true);
    setInviteListing(null);
    try {
      const teams = await teamOfferApi.recruitingTeams();
      if (!teams.length) {
        setBlocked({ reason: "team" });
        return;
      }
      setRecruitingTeams(teams);
      setOfferTeamId(teams[0]?.id ?? "");
      setOfferMessage("");
      setOfferListing(listing);
    } catch (reason) {
      setBlocked({ reason: playFailure(reason, "prepareOfferError", protectedError) });
    } finally {
      setOfferLoading(false);
    }
  }

  async function startInvite(listing: PublicPlayPlayerListing) {
    if (accountLoading || offerLoading || inviteLoading) return;
    if (!me) {
      const href = authenticationHref("/play");
      if (href) window.location.href = href;
      return;
    }
    setMemberError("");
    setNotice("");
    setInviteLoading(true);
    setOfferListing(null);
    try {
      const availableEvents = await playApi.managedEvents();
      if (!availableEvents.length) {
        setBlocked({ reason: "game" });
        return;
      }
      setManagedEvents(availableEvents);
      setInviteEventId(availableEvents[0]?.id ?? "");
      setInviteListing(listing);
    } catch (reason) {
      setBlocked({
        reason: playFailure(reason, "prepareInviteError", protectedError),
        about: "inviteTitle",
      });
    } finally {
      setInviteLoading(false);
    }
  }

  async function sendOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offerListing || !offerTeamId || offerLoading) return;
    const alreadyPending = actionState.teamOffers.some(
      (offer) => offer.listingId === offerListing.id && offer.teamId === offerTeamId,
    );
    if (alreadyPending) return;
    setOfferLoading(true);
    setMemberError("");
    setNotice("");
    try {
      await playApi.sendTeamOffer(offerListing.id, {
        teamId: offerTeamId,
        message: offerMessage.trim() || null,
      });
      await loadActionState();
      setNotice(
        playText("offerSent", {
          name: offerListing.presentation?.displayName ?? playText("player"),
        }),
      );
      setOfferListing(null);
      setRecruitingTeams([]);
      setOfferTeamId("");
      setOfferMessage("");
    } catch (reason) {
      setBlocked({ reason: playFailure(reason, "sendOfferError", protectedError) });
      setOfferListing(null);
    } finally {
      setOfferLoading(false);
    }
  }

  async function sendInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inviteListing || !inviteEventId || inviteLoading) return;
    const alreadyPending = actionState.eventInvites.some(
      (invite) => invite.listingId === inviteListing.id && invite.eventId === inviteEventId,
    );
    if (alreadyPending) return;
    setInviteLoading(true);
    setMemberError("");
    setNotice("");
    try {
      await playApi.sendEventInvite(inviteListing.id, { eventId: inviteEventId });
      await loadActionState();
      setNotice(
        playText("inviteSent", {
          name: inviteListing.presentation?.displayName ?? playText("player"),
        }),
      );
      setInviteListing(null);
      setInviteEventId("");
      await loadManagedEvents().catch(() => undefined);
    } catch (reason) {
      setBlocked({
        reason: playFailure(reason, "sendInviteError", protectedError),
        about: "inviteTitle",
      });
      setInviteListing(null);
    } finally {
      setInviteLoading(false);
    }
  }

  const signInHref = authenticationHref("/play");
  const selectedOfferPending = Boolean(
    offerListing &&
    offerTeamId &&
    actionState.teamOffers.some(
      (offer) => offer.listingId === offerListing.id && offer.teamId === offerTeamId,
    ),
  );
  const selectedInvitePending = Boolean(
    inviteListing &&
    inviteEventId &&
    actionState.eventInvites.some(
      (invite) => invite.listingId === inviteListing.id && invite.eventId === inviteEventId,
    ),
  );
  const actionBusy = accountLoading || offerLoading || inviteLoading;
  // The public list is capped to the newest listings, so an older own listing could fall outside it.
  // The availability rows live on the owner's own card, so it is always shown for the signed-in owner.
  const visibleListings: PublicPlayPlayerListing[] =
    me && myListing?.isPublished && !listings.some((listing) => listing.id === myListing.id)
      ? [
          {
            id: myListing.id,
            lookingForGame: myListing.lookingForGame,
            lookingForTeam: myListing.lookingForTeam,
            updatedAt: myListing.updatedAt,
            attendance: { recorded: 0, attended: 0, rate: null },
            pitchYellowCard: false,
            presentation: me.presentation,
          },
          ...listings,
        ]
      : listings;
  const selectedPlayer =
    openPlayer &&
    openPlayer.accountId === accountId &&
    activeView === "players" &&
    peopleView === "players"
      ? visibleListings.find(
          (listing) =>
            listing.id === openPlayer.id && listing.presentation?.username === openPlayer.username,
        )
      : undefined;

  useEffect(() => {
    setOpenPlayer(null);
    setOrganiser(undefined);
  }, [accountId, activeView, peopleView]);

  const visibleSchedule =
    activeView === "mine" ? mineGames : activeView === "games" ? events : emptySchedule;
  const nowMs = usePlayKickoffClock(visibleSchedule);
  const visibleEvents = events.filter((event) => Date.parse(event.startsAt) > nowMs);
  const banner = <PageBanner placementId="PLAY_TOP" className="page-banner--play" />;
  if (!ready)
    return (
      <section className="play-page">
        {banner}
        <PlayCatalogPending />
      </section>
    );

  const upcomingGames = mineGames
    .filter((match) => Date.parse(match.startsAt) > nowMs)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const pastGames = mineGames
    .filter((match) => Date.parse(match.startsAt) <= nowMs)
    .slice(0, PLAY_ORGANIZER_HISTORY_LIMIT);
  const mineCard = (game: PublicEvent) => (
    <PickupMatchCard
      key={game.id}
      title={game.title}
      description={game.description}
      dateLabel={formatDate(game.startsAt, language)}
      venueName={game.place?.name || game.venueName || game.address}
      goingCount={game._count.rsvps}
      capacity={game.capacity}
      format="Organizer"
      href={`/events/${game.id}`}
    />
  );

  return (
    <section className="play-page">
      {banner}
      <div className="hooma-lane--content">
        <Link className="page-banner__action page-banner__action--play" to="/events/new">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 5v14M5 12h14"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          {t("createMatch")}
        </Link>
      </div>

      <div className="hooma-lane--nav">
        <div
          className="play-view-tabs play-view-tabs--four"
          role="tablist"
          aria-label={t("sections")}
        >
          <button
            className={`play-view-tab${activeView === "games" ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={activeView === "games"}
            data-light-tab="sport"
            onClick={() => setActiveView("games")}
          >
            {t("games")}
          </button>
          <button
            className={`play-view-tab${activeView === "players" ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={activeView === "players"}
            data-light-tab="people"
            onClick={() => setActiveView("players")}
          >
            {t("players")}
          </button>
          <button
            className={`play-view-tab${activeView === "requests" ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={activeView === "requests"}
            data-light-tab="management"
            onClick={() => setActiveView("requests")}
          >
            Requests
          </button>
          <button
            className={`play-view-tab${activeView === "mine" ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={activeView === "mine"}
            data-light-tab="neutral"
            onClick={() => {
              setActiveView("mine");
              void loadMineGames();
            }}
          >
            {t("mine")}
          </button>
        </div>
      </div>

      {blocked ? (
        <div className="hooma-lane--content">
          <PlayBlockedPrompt block={blocked} onClose={() => setBlocked(null)} />
        </div>
      ) : null}

      {memberError ? (
        <div className="hooma-lane--content">
          <div className="play-state panel error">{memberError}</div>
        </div>
      ) : null}
      {notice ? (
        <div className="hooma-lane--content">
          <div className="play-state panel success">{notice}</div>
        </div>
      ) : null}

      {activeView === "games" ? (
        <div className="hooma-lane--content">
          <section className="play-section" aria-labelledby="open-matches-title">
            <div className="play-section-heading">
              <div>
                <p className="eyebrow">{t("games")}</p>
                <h2 id="open-matches-title">{t("pickupGames")}</h2>
              </div>
            </div>
            <OpenMatchFilters filters={filters} calendar={calendar} onChange={setFilters} />
            {eventsLoading ? <div className="play-state panel">{t("loadingGames")}</div> : null}
            {!eventsLoading && eventsError ? (
              <div className="play-state panel error">
                {t("loadGamesError")}: {eventsError}
              </div>
            ) : null}
            {!eventsError && (visibleEvents.length || eventsNextCursor) ? (
              <>
                <div className="play-match-list">
                  {visibleEvents.map((event) => (
                    <PickupMatchCard
                      key={event.id}
                      title={event.title}
                      description={event.description}
                      dateLabel={formatDate(event.startsAt, language)}
                      when={whenLabel(event.startsAt, language, t("today"), t("tomorrow"))}
                      {...(PersonOverlay && event.organiser
                        ? {
                            organiser: {
                              label: t("organisedBy"),
                              name: event.organiser.displayName,
                              avatar: (
                                <UserAvatar
                                  src={resolveCanonicalUserPhotoUrl(
                                    event.organiser.photoUrl,
                                    transport.baseUrl,
                                  )}
                                  displayName={event.organiser.displayName}
                                />
                              ),
                              onOpen: () => setOrganiser(event.organiser),
                            },
                          }
                        : {})}
                      venueName={event.place?.name || event.venueName || event.address}
                      communityName={event.community?.name ?? t("hoomaMatch")}
                      goingCount={event._count.rsvps}
                      capacity={event.capacity}
                      format={event.playDetails?.format ?? null}
                      href={`/events/${event.id}`}
                      labels={{
                        pickup: t("pickupMatch"),
                        essentials: t("matchEssentials"),
                        going: t("going"),
                        open: t("matchPage"),
                      }}
                    />
                  ))}
                </div>
                {eventsNextCursor ? (
                  <button
                    className="play-action play-action--secondary play-load-more"
                    type="button"
                    onClick={() => void loadMoreMatches()}
                    disabled={eventsLoading}
                  >
                    {eventsLoading ? t("loading") : t("moreGames")}
                  </button>
                ) : null}
              </>
            ) : null}
            {!eventsLoading && !eventsError && !visibleEvents.length && !eventsNextCursor ? (
              narrowed ? (
                <div className="play-state panel">
                  <strong>{t("noGamesMatch")}</strong>
                  <button
                    className="play-action play-action--secondary"
                    type="button"
                    onClick={() => setFilters({ ...NO_MATCH_FILTERS, showFull: filters.showFull })}
                  >
                    {t("clearFilters")}
                  </button>
                </div>
              ) : (
                <div className="play-state panel">
                  <strong>{t("emptyGames")}</strong>
                  <span>{t("firstGame")}</span>
                </div>
              )
            ) : null}
            {PersonOverlay && organiser ? (
              <PersonOverlay
                key={organiser.username}
                presentation={{ ...organiser, bio: null }}
                onClose={() => setOrganiser(undefined)}
              />
            ) : null}
          </section>
        </div>
      ) : null}

      {activeView === "players" ? (
        <div className="play-people">
          <div className="hooma-lane--content">
            <div className="play-people-tabs" role="group" aria-label={t("sections")}>
              <button
                type="button"
                className="hooma-touch-action hooma-touch-action--selection"
                aria-pressed={peopleView === "players"}
                onClick={() => setPeopleView("players")}
              >
                {t("players")}
              </button>
              <button
                type="button"
                className="hooma-touch-action hooma-touch-action--selection"
                aria-pressed={peopleView === "referees"}
                onClick={() => setPeopleView("referees")}
              >
                {t("referees")}
              </button>
            </div>
          </div>
          {peopleView === "referees" ? (
            <RefereeDirectory
              ownUsername={me?.id === accountId ? me?.presentation.username : undefined}
            />
          ) : null}
        </div>
      ) : null}
      {activeView === "players" && peopleView === "players" ? (
        <div className="hooma-lane--content">
          <section className="play-section" aria-labelledby="players-looking-title">
            {!accountLoading && !me && signInHref ? (
              <a className="play-player-publish" href={signInHref}>
                {t("loginPublish")}
              </a>
            ) : null}
            {!accountLoading && me ? (
              <div className="play-player-editor">
                <div className="play-player-editor__heading">
                  <strong>{myListing?.isPublished ? t("availability") : t("wantToPlay")}</strong>
                  {myListing?.isPublished ? (
                    <span className="play-looking-badge">
                      <i aria-hidden="true" /> {t("cardPublished")}
                    </span>
                  ) : null}
                  <span>
                    {myListing?.isPublished ? t("chooseSearch") : t("publishForDiscovery")}
                  </span>
                </div>
                {myListing?.isPublished ? (
                  <button
                    className="play-player-editor__action play-player-editor__action--danger"
                    type="button"
                    disabled={saving}
                    data-light-action="danger"
                    onClick={() => void setAvailability({ isPublished: false }, t("cardRemoved"))}
                  >
                    {saving ? t("saving") : t("removeCard")}
                  </button>
                ) : (
                  <button
                    className="play-player-editor__action"
                    type="button"
                    disabled={saving}
                    onClick={() => void setAvailability({ isPublished: true }, t("cardNowVisible"))}
                  >
                    {saving ? t("saving") : t("publishCard")}
                  </button>
                )}
              </div>
            ) : null}
            {offerListing ? (
              <form
                ref={offerFormRef}
                className="play-sheet panel"
                onSubmit={sendOffer}
                tabIndex={-1}
              >
                <div className="play-sheet__person">
                  <div className="play-sheet__avatar" aria-hidden="true">
                    <UserAvatar
                      src={resolveCanonicalUserPhotoUrl(
                        offerListing.presentation?.photoUrl,
                        transport.baseUrl,
                      )}
                      displayName={offerListing.presentation?.displayName ?? t("player")}
                    />
                  </div>
                  <div>
                    <strong>{offerListing.presentation?.displayName ?? t("player")}</strong>
                    <small>
                      {offerListing.presentation?.username
                        ? `@${offerListing.presentation.username}`
                        : t("lookingTeam")}
                    </small>
                  </div>
                </div>
                <div>
                  <h3>{t("offerSpot")}</h3>
                  <p>{t("chooseTeam")}</p>
                </div>
                <div className="play-sheet__choices" role="listbox" aria-label="Teams">
                  {recruitingTeams.map((team) => (
                    <button
                      key={team.id}
                      type="button"
                      role="option"
                      aria-selected={offerTeamId === team.id}
                      className={`play-sheet__choice${offerTeamId === team.id ? " is-selected" : ""}`}
                      disabled={offerLoading}
                      onClick={() => setOfferTeamId(team.id)}
                    >
                      <strong>{team.name}</strong>
                      <span>{t("offerRosterSpot")}</span>
                    </button>
                  ))}
                </div>
                <label>
                  {t("messageOptional")}
                  <textarea
                    value={offerMessage}
                    onChange={(event) => setOfferMessage(event.target.value)}
                    maxLength={240}
                    rows={3}
                    placeholder={t("trainingExample")}
                    disabled={offerLoading}
                  />
                </label>
                {selectedOfferPending ? <p>{t("duplicateOffer")}</p> : null}
                <button
                  className="play-action play-action--commit play-action--block"
                  type="submit"
                  disabled={offerLoading || !offerTeamId || selectedOfferPending}
                >
                  {offerLoading
                    ? t("sending")
                    : selectedOfferPending
                      ? t("offerPending")
                      : t("sendOffer")}
                </button>
                <button
                  className="play-action play-action--quiet"
                  type="button"
                  disabled={offerLoading}
                  onClick={() => setOfferListing(null)}
                >
                  {t("cancel")}
                </button>
              </form>
            ) : null}
            {inviteListing ? (
              <form
                ref={inviteFormRef}
                className="play-sheet panel"
                onSubmit={sendInvite}
                tabIndex={-1}
              >
                <div className="play-sheet__person">
                  <div className="play-sheet__avatar" aria-hidden="true">
                    <UserAvatar
                      src={resolveCanonicalUserPhotoUrl(
                        inviteListing.presentation?.photoUrl,
                        transport.baseUrl,
                      )}
                      displayName={inviteListing.presentation?.displayName ?? t("player")}
                    />
                  </div>
                  <div>
                    <strong>{inviteListing.presentation?.displayName ?? t("player")}</strong>
                    <small>
                      {inviteListing.presentation?.username
                        ? `@${inviteListing.presentation.username}`
                        : t("lookingGame")}
                    </small>
                  </div>
                </div>
                <div>
                  <h3>
                    {inviteListing.presentation?.displayName
                      ? t("inviteNamed", { name: inviteListing.presentation.displayName })
                      : t("inviteTitle")}
                  </h3>
                  <p>{t("chooseGame")}</p>
                </div>
                <div className="play-sheet__choices" role="listbox" aria-label={t("games")}>
                  {managedEvents.map((managedEvent) => (
                    <button
                      key={managedEvent.id}
                      type="button"
                      role="option"
                      aria-selected={inviteEventId === managedEvent.id}
                      className={`play-sheet__choice${
                        inviteEventId === managedEvent.id ? " is-selected" : ""
                      }`}
                      disabled={inviteLoading}
                      onClick={() => setInviteEventId(managedEvent.id)}
                    >
                      <strong>{managedEvent.title}</strong>
                      <span>{formatDate(managedEvent.startsAt, language)}</span>
                    </button>
                  ))}
                </div>
                {selectedInvitePending ? <p>{t("duplicateInvite")}</p> : null}
                <button
                  className="play-action play-action--commit play-action--block"
                  type="submit"
                  disabled={inviteLoading || !inviteEventId || selectedInvitePending}
                >
                  {inviteLoading
                    ? t("sending")
                    : selectedInvitePending
                      ? t("invitePending")
                      : t("sendInvite")}
                </button>
                <button
                  className="play-action play-action--quiet"
                  type="button"
                  disabled={inviteLoading}
                  onClick={() => setInviteListing(null)}
                >
                  {t("cancel")}
                </button>
              </form>
            ) : null}
            <h2 id="players-looking-title" className="play-list-title">
              {t("lookingToPlay")}
            </h2>
            {playersLoading ? <div className="play-state panel">{t("loadingPlayers")}</div> : null}
            {!playersLoading && playersError ? (
              <div className="play-state panel error">{playersError}</div>
            ) : null}
            {!playersLoading && !playersError && visibleListings.length ? (
              <div className="play-player-list">
                {visibleListings.map((listing) => (
                  <PlayPlayerCard
                    listing={listing}
                    key={listing.id}
                    onInvite={(candidate) => void startInvite(candidate)}
                    onHire={(candidate) => void startHire(candidate)}
                    onOpenProfile={
                      PlayerOverlay
                        ? (username) => setOpenPlayer({ id: listing.id, username, accountId })
                        : undefined
                    }
                    actionDisabled={actionBusy}
                    ownership={
                      myListing?.id === listing.id
                        ? { busy: saving, onSetIntention: setIntention }
                        : undefined
                    }
                  />
                ))}
              </div>
            ) : null}
            {!playersLoading && !playersError && !visibleListings.length ? (
              <div className="play-player-empty panel">
                <strong>{t("emptyPlayers")}</strong>
                <span>{t("publicAvailability")}</span>
              </div>
            ) : null}
            {PlayerOverlay && selectedPlayer ? (
              <PlayerOverlay
                key={selectedPlayer.id}
                listing={selectedPlayer}
                onClose={() => setOpenPlayer(null)}
                actions={
                  !actionBusy &&
                  me &&
                  me.id === accountId &&
                  me.presentation.username !== selectedPlayer.presentation?.username
                    ? [
                        ...(selectedPlayer.lookingForGame
                          ? [
                              {
                                label: t("playerCardInvite"),
                                run: () => {
                                  setOpenPlayer(null);
                                  void startInvite(selectedPlayer);
                                },
                              },
                            ]
                          : []),
                        ...(selectedPlayer.lookingForTeam
                          ? [
                              {
                                label: t("offerSpot"),
                                run: () => {
                                  setOpenPlayer(null);
                                  void startHire(selectedPlayer);
                                },
                              },
                            ]
                          : []),
                      ]
                    : undefined
                }
              />
            ) : null}
          </section>
        </div>
      ) : null}

      {activeView === "requests" ? (
        <div className="hooma-lane--content">
          <PlayRequestsPane />
        </div>
      ) : null}

      {activeView === "mine" ? (
        <div className="hooma-lane--content">
          <section className="play-section play-mine" aria-labelledby="mine-title">
            <div className="play-section-heading">
              <div>
                <p className="eyebrow">{t("mine")}</p>
                <h2 id="mine-title">{t("yourBoard")}</h2>
              </div>
            </div>
            {!accountLoading && !me ? (
              <div className="play-state panel">
                <strong>{t("loginMine")}</strong>
                {signInHref ? (
                  <a className="play-action play-action--commit" href={signInHref}>
                    {t("signIn")}
                  </a>
                ) : null}
              </div>
            ) : null}
            {me ? (
              <>
                <div className="play-mine-listing panel">
                  {myListing?.isPublished ? (
                    <>
                      <span className="play-looking-badge">
                        <i aria-hidden="true" /> {t("cardPublished")}
                      </span>
                      <strong>{t("myCardVisible")}</strong>
                      <button
                        className="play-action play-action--secondary"
                        type="button"
                        onClick={() => setActiveView("players")}
                      >
                        {t("managePlayers")}
                      </button>
                    </>
                  ) : (
                    <>
                      <strong>{t("unlisted")}</strong>
                      <span>{t("publishWhenReady")}</span>
                      <button
                        className="play-action play-action--primary"
                        type="button"
                        onClick={() => setActiveView("players")}
                      >
                        {t("goPlayers")}
                      </button>
                    </>
                  )}
                </div>
                <h3 className="play-mine-heading">{t("yourGames")}</h3>
                {mineError ? (
                  <p className="error" role="alert">
                    {mineError}{" "}
                    <button type="button" onClick={() => void loadMineGames()}>
                      {t("retry")}
                    </button>
                  </p>
                ) : null}
                {mineLoading ? <p className="play-mine-empty">{t("loadingGames")}</p> : null}
                {upcomingGames.length ? (
                  <div className="play-match-list">{upcomingGames.map(mineCard)}</div>
                ) : null}
                <PlayAgainHistory key={me.id} latestHistoryId={pastGames[0]?.id} />
                {pastGames.length ? (
                  <>
                    <h3 className="play-mine-heading">{t("pastGames")}</h3>
                    <div className="play-match-list">{pastGames.map(mineCard)}</div>
                  </>
                ) : null}
                {mineNextCursor && (upcomingGames.length || pastGames.length) ? (
                  <button
                    type="button"
                    disabled={mineLoading}
                    onClick={() => void loadMoreMineGames()}
                  >
                    {t("loadMore")}
                  </button>
                ) : null}
                {!upcomingGames.length && !pastGames.length && !mineError && !mineLoading ? (
                  <p className="play-mine-empty">{t("emptyMine")}</p>
                ) : null}
                <h3 className="play-mine-heading">{t("waitingOnYou")}</h3>
                <EventInvitesPanel />
                <TeamOffersPanel />
                <TeamGameGuestInvitesPanel />
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}

function formatDate(value: string, language?: string) {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
