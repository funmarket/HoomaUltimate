import { useProfileText } from "./use-profile-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { UserAvatar } from "@hooma/ui/media";
import type { PlayerMatchRecords, RefereeAssignmentPage } from "@hooma/contracts/officiating";
import { PROFILE_IDENTITIES, type ProfileResponse } from "@hooma/contracts/profile";
import {
  PitchStandingNotice,
  CarIcon,
  EditIcon,
  UsersIcon,
  ChevronRightIcon,
  TeamOffersPanel,
  createProfileApi,
  resolveCanonicalUserPhotoUrl,
  useHoomaFrontend,
  useVisibleSportingRead,
} from "@hooma/frontend/profile";
import { useAccount } from "../account/AccountProvider";
import { formatPassportLabel, PassportHeader } from "./PassportHeader";
import { AthleteIdentityCard } from "./AthleteIdentityCard";
import { ProfileEditor } from "./ProfileEditor";
import "./profile.css";
import { ProfileDrivePanel } from "./ProfileDrivePanel";
import "@fontsource/saira-semi-condensed/latin-700.css";
import { DRIVER_REGISTRATION_PATH } from "./driver-registration-path";
import {
  ProfileIdentityLabel,
  ProfileInterests,
  ProfileIcon,
  ProfilePortrait,
  ProfileStadiumHeading,
} from "./ProfileArtwork";

const keepRecordsCurrent = () => true;

function FootballRecords({
  load,
}: {
  readonly load: (signal: AbortSignal) => Promise<PlayerMatchRecords>;
}) {
  const records = useVisibleSportingRead(load, keepRecordsCurrent);
  if (!records?.trackedMatches) return null;
  return (
    <section aria-label="Football records">
      <h2>Football records</h2>
      {records.liveMatches > 0 ? <p role="status">Includes live matches</p> : null}
      <dl className="hooma-passport-stats">
        <div>
          <dt>Matches played</dt>
          <dd>{records.playedMatches}</dd>
        </div>
        <div>
          <dt>Goals</dt>
          <dd>{records.goals}</dd>
        </div>
        <div>
          <dt>Assists</dt>
          <dd>{records.assists}</dd>
        </div>
        <div>
          <dt>Fouls</dt>
          <dd>{records.fouls}</dd>
        </div>
        <div>
          <dt>Yellow cards</dt>
          <dd>{records.yellowCards}</dd>
        </div>
        <div>
          <dt>Red cards</dt>
          <dd>{records.redCards}</dd>
        </div>
        {records.playingSeconds === null ? null : (
          <div>
            <dt>Minutes recorded</dt>
            <dd>{Math.floor(records.playingSeconds / 60)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function RefereeAssignments({
  api,
  context,
  month,
}: {
  api: ReturnType<typeof createProfileApi>;
  context: "TOURNAMENT" | "TEAM_GAME" | "PRIVATE" | "PLAY";
  month: Date;
}) {
  const [page, setPage] = useState<RefereeAssignmentPage>({
    items: [],
    nextCursor: null,
  });
  const [cursor, setCursor] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void api.refereeAssignments(context, cursor, controller.signal).then(
      (response) => {
        if (controller.signal.aborted) return;
        setPage((previous) => ({
          ...response,
          items: cursor ? [...previous.items, ...response.items] : response.items,
        }));
        setLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [api, context, cursor, retry]);

  // Dates use the device's local calendar, not the UTC date portion of an instant.
  const ordered = [...page.items]
    .filter((item) => {
      if (!item.scheduledAt) return true;
      const date = new Date(item.scheduledAt);
      return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
    })
    .sort((a, b) => (a.scheduledAt ?? "9999").localeCompare(b.scheduledAt ?? "9999"));
  const days = new Map<string, typeof ordered>();
  for (const item of ordered) {
    const label = item.scheduledAt
      ? new Date(item.scheduledAt).toLocaleDateString(undefined, {
          dateStyle: "full",
        })
      : "Kickoff not set";
    const items = days.get(label) ?? [];
    items.push(item);
    days.set(label, items);
  }
  return (
    <section className="referee-profile-assignments" aria-busy={loading}>
      <h3>
        {context === "TOURNAMENT"
          ? "Tournament fixtures"
          : context === "PRIVATE"
            ? "My Games / Private Reports"
            : context === "PLAY"
              ? "Play games"
              : "Team games"}
      </h3>
      {[...days].map(([day, items]) => (
        <section className="referee-profile-calendar-day" key={day}>
          <h4>{day}</h4>
          <ul>
            {items.map((item) => {
              const target =
                item.context.type === "TOURNAMENT"
                  ? `/tournaments/${encodeURIComponent(item.context.tournamentId)}/matches/${encodeURIComponent(item.context.matchId)}`
                  : item.context.type === "PRIVATE"
                    ? `/referee/private/${encodeURIComponent(item.context.fixtureId)}`
                    : item.context.type === "PLAY"
                      ? `/events/${encodeURIComponent(item.context.eventId)}/referee`
                      : `/teams/games/${encodeURIComponent(item.context.gameId)}/referee`;
              return (
                <li key={item.id}>
                  <Link className="profile-context-link" to={target}>
                    <strong dir="auto">
                      {item.homeName ?? "Home"} · {item.awayName ?? "Away"}
                    </strong>
                    <span>
                      {item.completed
                        ? "Completed"
                        : item.status === "PENDING"
                          ? "Invitation pending"
                          : "Accepted"}
                    </span>
                  </Link>
                  {item.scheduledAt ? (
                    <time dateTime={item.scheduledAt}>
                      {new Date(item.scheduledAt).toLocaleTimeString(undefined, {
                        timeStyle: "short",
                      })}
                    </time>
                  ) : null}
                  {item.venueLabel ? <small dir="auto">{item.venueLabel}</small> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {loading ? <p role="status">Loading fixtures…</p> : null}
      {failed ? (
        <button
          type="button"
          className="profile-context-link"
          onClick={() => setRetry((n) => n + 1)}
        >
          Retry fixtures
        </button>
      ) : null}
      {!loading && !failed && ordered.length === 0 ? (
        <p>
          {page.nextCursor
            ? "No fixtures in this month among the loaded assignments."
            : "No assigned fixtures this month."}
        </p>
      ) : null}
      {!loading && !failed && page.nextCursor ? (
        <button
          type="button"
          className="profile-context-link"
          onClick={() => setCursor(page.nextCursor ?? undefined)}
        >
          Load more assignments
        </button>
      ) : null}
    </section>
  );
}

function RefereeCenter({ api }: { api: ReturnType<typeof createProfileApi> }) {
  const location = useLocation();
  const [open, setOpen] = useState(
    () => new URLSearchParams(location.search).get("refereeCenter") === "1",
  );
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const moveMonth = (offset: number) =>
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  return (
    <details
      className="referee-profile-center"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="profile-context-link">Referee Center</summary>
      {open ? (
        <>
          <div className="referee-profile-calendar-nav">
            <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}>
              ‹
            </button>
            <h3 aria-live="polite">
              {month.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </h3>
            <button type="button" aria-label="Next month" onClick={() => moveMonth(1)}>
              ›
            </button>
          </div>
          <Link className="profile-context-link" to="/events/new?type=PLAY">
            Create Play game
          </Link>
          <RefereeAssignments api={api} context="TOURNAMENT" month={month} />
          <RefereeAssignments api={api} context="TEAM_GAME" month={month} />
          <RefereeAssignments api={api} context="PLAY" month={month} />
          <Link className="profile-context-link" to="/referee/private/new">
            Create private match
          </Link>
          <RefereeAssignments api={api} context="PRIVATE" month={month} />
        </>
      ) : null}
    </details>
  );
}

export function ProfilePage() {
  const { t } = useProfileText();
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error, refresh } = useAccount();

  if (loading && !me) {
    return (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingProfile")}</p>
      </div>
    );
  }

  if (!me) {
    const signInHref = authenticationHref("/profile");
    return (
      <div className="hooma-lane--content">
        <section className="panel">
          <p className="error">
            {error ? t("unableToLoadYourHoomaProfile") : t("signInToViewYourHoomaProfile")}
          </p>
          {error ? (
            <>
              <p className="muted">{error}</p>
              <button type="button" onClick={() => void refresh()}>
                {t("tryAgain")}
              </button>
            </>
          ) : signInHref ? (
            <a href={signInHref}>{t("signIn")}</a>
          ) : null}
        </section>
      </div>
    );
  }

  return <ProfileWorkspace key={me.id} me={me} />;
}

function ProfileWorkspace({ me }: { me: MeResponse }) {
  const { t } = useProfileText();
  const { transport } = useHoomaFrontend();
  const { refresh } = useAccount();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const editing = query.get("edit") === "1";
  const passport = !editing && query.get("view") === "passport";
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | true>("");
  const [revision, setRevision] = useState(0);
  const [avatarSyncNeeded, setAvatarSyncNeeded] = useState(false);
  const editLink = useRef<HTMLAnchorElement>(null);
  const wasEditing = useRef(editing);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    void profileApi.mine().then(
      (value) => {
        if (!active) return;
        setProfile(value);
        setLoading(false);
      },
      (reason: unknown) => {
        if (!active) return;
        setLoadError(reason instanceof Error ? reason.message : true);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [profileApi, revision]);

  useEffect(() => {
    if (!editing && wasEditing.current) {
      editLink.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);

  useEffect(() => {
    if (!editing && avatarSyncNeeded) {
      setAvatarSyncNeeded(false);
      setRevision((value) => value + 1);
      void refresh();
    }
  }, [editing, avatarSyncNeeded, refresh]);

  function closeEditor() {
    if (location.state?.fromProfile === true) {
      navigate(-1);
    } else {
      navigate("/profile", { replace: true });
    }
  }

  const profileStatus = loading ? (
    <p className="status">{t("loadingPassportDetails")}</p>
  ) : loadError ? (
    <div className="panel profile-inline-state">
      <p className="error">
        {loadError === true ? t("unableToLoadCanonicalProfileDetails") : loadError}
      </p>
      <button
        className="hooma-outline-control"
        type="button"
        onClick={() => setRevision((value) => value + 1)}
      >
        {t("tryAgain")}
      </button>
    </div>
  ) : null;
  const savedPresentation = profile?.presentation ?? me.presentation;

  return (
    <div className="hooma-lane--content">
      <section
        className={`profile-page${!editing && !passport ? " profile-page--home" : ""}`}
        aria-label={editing ? t("editProfile") : passport ? t("myPassport") : t("myProfile")}
      >
        {editing ? (
          profile ? (
            <ProfileEditor
              profile={profile}
              profileApi={profileApi}
              onCommit={async (updated) => {
                setAvatarSyncNeeded(false);
                setProfile(updated);
                await refresh();
              }}
              onCancel={closeEditor}
              onAvatarSyncNeeded={() => setAvatarSyncNeeded(true)}
            />
          ) : (
            <>
              <h1>{t("editProfile")}</h1>
              {profileStatus}
              <button className="hooma-outline-control" type="button" onClick={closeEditor}>
                {t("cancel")}
              </button>
            </>
          )
        ) : (
          <>
            {passport ? (
              <>
                <header className="profile-passport-intro profile-field-stage">
                  <Link to="/profile" aria-label={t("backToMyProfile")}>
                    ‹
                  </Link>
                  <div>
                    <h2>{t("myPassport")}</h2>
                    <p>{t("yourIdentitiesFootballAndAffiliations")}</p>
                  </div>
                </header>
                <PassportHeader
                  presentation={savedPresentation}
                  identities={profile?.identities}
                  player={profile?.player}
                />
              </>
            ) : (
              <>
                <div className="profile-home-identity">
                  <ProfileStadiumHeading title={<h1>{t("myProfile")}</h1>}>
                    {t("yourGameYourRideYourCommunity")}
                  </ProfileStadiumHeading>
                  <ProfilePortrait
                    avatar={
                      <>
                        <div className="profile-home-identity__portrait">
                          <UserAvatar
                            displayName={savedPresentation.displayName}
                            src={resolveCanonicalUserPhotoUrl(
                              savedPresentation.photoUrl,
                              transport.baseUrl,
                            )}
                          />
                        </div>
                        <Link
                          className="profile-portrait-camera"
                          to="?edit=1#profile-photo"
                          state={{ fromProfile: true }}
                          aria-label={t("changeProfilePhoto")}
                        >
                          <ProfileIcon name="camera" />
                        </Link>
                      </>
                    }
                  >
                    <div className="profile-portrait__name">
                      <h2>{savedPresentation.displayName}</h2>
                      <Link
                        to="?edit=1#profile-name"
                        state={{ fromProfile: true }}
                        aria-label={t("editDisplayName")}
                      >
                        <EditIcon aria-hidden="true" />
                      </Link>
                    </div>
                    <p className="profile-portrait__handle">@{savedPresentation.username}</p>
                    <ProfileInterests identities={profile?.identities ?? []} />
                  </ProfilePortrait>
                </div>
                {profile ? (
                  <section className="profile-identities-panel" aria-label={t("hoomaIdentities")}>
                    <header className="profile-panel-heading">
                      <ProfileIcon name="identity" />
                      <div>
                        <h2>{t("hoomaIdentities")}</h2>
                        <p>{t("yourRolesAndPassionsOnHooma")}</p>
                      </div>
                    </header>
                    <ul className="profile-identity-chips">
                      {PROFILE_IDENTITIES.map((identity) => {
                        const selected = profile.identities.includes(identity);
                        return (
                          <li key={identity} data-selected={selected}>
                            <ProfileIdentityLabel identity={identity} selected={selected} />
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
                <dl className="profile-home-stats" aria-label={t("profileStatistics")}>
                  <div>
                    <ProfileIcon name="PLAYER" />
                    <dt>{t("matches")}</dt>
                    <dd aria-label={t("unavailable")}>—</dd>
                  </div>
                  <div>
                    <UsersIcon aria-hidden="true" />
                    <dt>Teams</dt>
                    <dd>{me.teams.length}</dd>
                  </div>
                  <div>
                    <ProfileIcon name="rating" />
                    <dt>{t("rideRating")}</dt>
                    <dd aria-label={t("unavailable")}>—</dd>
                  </div>
                  <div>
                    <UsersIcon aria-hidden="true" />
                    <dt>{t("communityScore")}</dt>
                    <dd aria-label={t("unavailable")}>—</dd>
                  </div>
                </dl>
              </>
            )}
            <nav
              className={`profile-command-rail${passport ? " profile-command-rail--passport" : ""}`}
              aria-label={t("profileShortcuts")}
            >
              <Link ref={editLink} to="?edit=1" state={{ fromProfile: true }}>
                <EditIcon aria-hidden="true" />
                <span>{t("editProfile")}</span>
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
              <Link to={passport ? "/profile" : "?view=passport"}>
                {passport ? (
                  <ChevronRightIcon className="profile-shortcut-back" aria-hidden="true" />
                ) : (
                  <ProfileIcon name="passport" />
                )}
                <span>{passport ? t("myProfile") : t("passport")}</span>
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
              <Link to={DRIVER_REGISTRATION_PATH}>
                <ProfileIcon name="card" />
                <span>{t("driverCard")}</span>
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
              {passport ? (
                <Link to={`/profile/${encodeURIComponent(savedPresentation.username)}`}>
                  <UsersIcon aria-hidden="true" />
                  <span>{t("publicPreview")}</span>
                </Link>
              ) : (
                <>
                  <Link to={`${DRIVER_REGISTRATION_PATH}#vehicle-details`}>
                    <CarIcon aria-hidden="true" />
                    <span>{t("myVehicle")}</span>
                    <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
                  </Link>
                  <Link to="?edit=1#profile-privacy" state={{ fromProfile: true }}>
                    <ProfileIcon name="shield" />
                    <span>{t("privacy")}</span>
                    <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
                  </Link>
                </>
              )}
            </nav>
            {profileStatus}
            {passport && <FootballRecords load={profileApi.playerMatchRecords} />}
            {passport && profile?.identities.includes("ATHLETE") ? (
              <AthleteIdentityCard presentation={savedPresentation} />
            ) : null}
            {profile?.identities.includes("REFEREE") ? (
              <section
                className="profile-identities-panel referee-profile-card"
                aria-label={t("refereeCard")}
              >
                <header className="profile-panel-heading">
                  <ProfileIcon name="REFEREE" />
                  <div>
                    <h2>{t("refereeCard")}</h2>
                    <p>{t("refereeSelfDeclared")}</p>
                  </div>
                </header>
                <div className="referee-profile-card__identity">
                  <UserAvatar
                    src={resolveCanonicalUserPhotoUrl(
                      savedPresentation.photoUrl,
                      transport.baseUrl,
                    )}
                    displayName={savedPresentation.displayName}
                  />
                  <div>
                    <strong dir="auto">{savedPresentation.displayName}</strong>
                    <p dir="auto">@{savedPresentation.username}</p>
                  </div>
                </div>
                <Link className="profile-context-link" to="?edit=1" state={{ fromProfile: true }}>
                  {t("editRefereeIdentity")} <span aria-hidden="true">›</span>
                </Link>
                <RefereeCenter api={profileApi} />
              </section>
            ) : null}
            <ProfileDrivePanel />
            {!passport ? (
              <Link
                className="profile-text-link"
                to={`/profile/${encodeURIComponent(savedPresentation.username)}`}
              >
                {t("publicPreview")}
              </Link>
            ) : null}
            <ProfileContent me={me} profile={profile} featured={!passport} />
            {!passport && profile?.identities.includes("ATHLETE") ? (
              <AthleteIdentityCard presentation={savedPresentation} />
            ) : null}
            {!passport && savedPresentation.bio ? (
              <p className="public-profile-bio">{savedPresentation.bio}</p>
            ) : null}
            <PitchStandingNotice />
            <TeamOffersPanel
              onAccepted={async () => {
                await refresh();
              }}
            />
          </>
        )}
      </section>
    </div>
  );
}

export function ProfileContent({
  me,
  profile,
  featured,
}: {
  me: MeResponse;
  profile?: ProfileResponse | null;
  featured: boolean;
}) {
  const { t } = useProfileText();
  const presentation = profile?.presentation ?? me.presentation;
  const canEnterPlatformControlRoom =
    me.platformRoles.includes("PLATFORM_ADMIN") || me.managerCapabilities.length > 0;

  const affiliationClass = featured
    ? "profile-affiliation profile-affiliation--featured"
    : "profile-affiliation";
  const memberClass = featured ? "profile-member-list" : "profile-links";

  return (
    <>
      {!featured && presentation.bio ? (
        <p className="public-profile-bio">{presentation.bio}</p>
      ) : null}

      <section className={affiliationClass}>
        <h3>
          {featured ? <UsersIcon aria-hidden="true" /> : null}
          {t("myTeams")}
        </h3>
        {me.teams.length ? (
          <div className={memberClass}>
            {me.teams.map((team) => (
              <a href={`/teams/${team.id}`} key={team.id}>
                <strong>{team.name}</strong>
                <span>
                  {[
                    team.isPlayer ? t("player") : null,
                    ...team.responsibilities.map((role) =>
                      role === "COACH" ? t("coach") : t("assistant"),
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </a>
            ))}
          </div>
        ) : (
          <p>{t("noTeamMembershipsYet")}</p>
        )}
      </section>
      <section className={affiliationClass}>
        <h3>
          {featured ? <UsersIcon aria-hidden="true" /> : null}
          {t("myHooma")}
        </h3>
        {me.communities.length ? (
          <div className={memberClass}>
            {me.communities.map((community) => (
              <div className="profile-responsibility-row" key={community.id}>
                <a href={`/hooma/${community.id}`}>
                  <strong>{community.name}</strong>
                  <span>
                    {community.role === "FOUNDER"
                      ? t("founder")
                      : community.role === "COACH"
                        ? t("coach")
                        : t("member")}
                  </span>
                </a>
                {community.role === "FOUNDER" ? (
                  <a
                    className={featured ? "profile-text-link" : "hooma-outline-control"}
                    href={`/hooma/${community.id}/edit`}
                    aria-label={t("manageName", { name: community.name })}
                  >
                    {t("manage")}
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p>{t("noCommunityMembershipsYet")}</p>
        )}
      </section>
      {me.athletesCommunities?.length ? (
        <section className={affiliationClass}>
          <h3>
            {featured ? <UsersIcon aria-hidden="true" /> : null}
            {t("athletesCommunities")}
          </h3>
          <div className={memberClass}>
            {me.athletesCommunities.map((community) => (
              <div key={community.id} className="profile-responsibility-row">
                <strong>{community.name}</strong>
                <span>{formatPassportLabel(community.role)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <div className="profile-utility-actions">
        {profile?.identities.includes("GAMER") ? (
          <Link
            className={
              featured ? "profile-text-link" : "hooma-outline-control profile-utility-link"
            }
            to="/gamers?view=gaming"
          >
            {t("manageGameProfiles")}
          </Link>
        ) : null}
        {canEnterPlatformControlRoom ? (
          <a className={featured ? "profile-text-link" : "admin-link"} href="/admin">
            {t("openPlatformControlRoom")}
          </a>
        ) : null}
      </div>
    </>
  );
}
