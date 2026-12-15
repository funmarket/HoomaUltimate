import { PitchOwnerProfileSection } from "./PitchOwnerProfileSection";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import { UserAvatar } from "@hooma/ui/media";
import type { PlayerMatchRecords } from "@hooma/contracts/officiating";
import type { ProfileResponse } from "@hooma/contracts/profile";
import {
  PitchStandingNotice,
  CarIcon,
  EditIcon,
  TicketIcon,
  UsersIcon,
  ChevronRightIcon,
  TeamOffersPanel,
  createProfileApi,
  resolveCanonicalUserPhotoUrl,
  useHoomaFrontend,
  useVisibleSportingRead,
} from "@hooma/frontend/profile";
import { useAccount } from "../account/AccountProvider";
import { formatPassportLabel, PassportBadges, PassportHeader } from "./PassportHeader";
import { AthleteIdentityCard } from "./AthleteIdentityCard";
import { ProfileEditor } from "./ProfileEditor";
import "./profile.css";
import { ProfileVehicleSummary } from "./ProfileVehicleSummary";
import "@fontsource/saira-semi-condensed/latin-700.css";
import { DRIVER_REGISTRATION_PATH } from "./driver-registration-path";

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

function DriverRegistrationEntry({ featured = false }: { featured?: boolean }) {
  return (
    <section
      className={`profile-driver-entry${featured ? " profile-driver-entry--featured" : ""}`}
      aria-label="Drive With HOOMA"
    >
      {featured ? (
        <img
          className="profile-driver-entry__car"
          src="/brand/profile/D06-FRONT.webp"
          width="480"
          height="320"
          loading="lazy"
          alt=""
        />
      ) : null}
      <div className="profile-driver-entry__body">
        <div>
          {featured ? null : <p className="profile-kicker">ON THE MOVE</p>}
          <h2>{featured ? <CarIcon aria-hidden="true" /> : null}Drive With HOOMA</h2>
          <p>Manage your Driver Card, vehicle and what people can see.</p>
        </div>
        <ProfileVehicleSummary />
        <Link className="profile-driver-entry__action" to={DRIVER_REGISTRATION_PATH}>
          Create or manage Driver Card <span aria-hidden="true">›</span>
        </Link>
      </div>
    </section>
  );
}

export function ProfilePage() {
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error, refresh } = useAccount();

  if (loading && !me) {
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading profile…</p>
      </div>
    );
  }

  if (!me) {
    const signInHref = authenticationHref("/profile");
    return (
      <div className="hooma-lane--content">
        <section className="panel">
          <p className="error">
            {error ? "Unable to load your HOOMA profile." : "Sign in to view your HOOMA Profile."}
          </p>
          {error ? (
            <>
              <p className="muted">{error}</p>
              <button type="button" onClick={() => void refresh()}>
                Try again
              </button>
            </>
          ) : signInHref ? (
            <a href={signInHref}>Sign in</a>
          ) : null}
        </section>
      </div>
    );
  }

  return <ProfileWorkspace key={me.id} me={me} />;
}

function ProfileWorkspace({ me }: { me: MeResponse }) {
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
  const [loadError, setLoadError] = useState("");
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
        setLoadError(
          reason instanceof Error ? reason.message : "Unable to load canonical profile details",
        );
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
    <p className="status">Loading Passport details…</p>
  ) : loadError ? (
    <div className="panel profile-inline-state">
      <p className="error">{loadError}</p>
      <button
        className="hooma-outline-control"
        type="button"
        onClick={() => setRevision((value) => value + 1)}
      >
        Try again
      </button>
    </div>
  ) : null;
  const savedPresentation = profile?.presentation ?? me.presentation;

  return (
    <div className="hooma-lane--content">
      <section
        className={`profile-page${!editing && !passport ? " profile-page--home" : ""}`}
        aria-label={editing ? "Edit Profile" : passport ? "My Passport" : "My Profile"}
      >
        {editing ? (
          profile ? (
            <>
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
              {profile.identities.includes("ATHLETE") ? (
                <AthleteIdentityCard presentation={savedPresentation} />
              ) : null}
              <DriverRegistrationEntry />
              <PitchOwnerProfileSection />
            </>
          ) : (
            <>
              <h1>Edit Profile</h1>
              {profileStatus}
              <button className="hooma-outline-control" type="button" onClick={closeEditor}>
                Cancel
              </button>
            </>
          )
        ) : (
          <>
            {passport ? (
              <>
                <header className="profile-passport-intro profile-field-stage">
                  <Link to="/profile" aria-label="Back to My Profile">
                    ‹
                  </Link>
                  <div>
                    <h2>My Passport</h2>
                    <p>Your identities, football and affiliations.</p>
                  </div>
                </header>
                <PassportHeader
                  presentation={savedPresentation}
                  identities={profile?.identities}
                  player={profile?.player}
                />
              </>
            ) : (
              <header className="profile-home-identity">
                <div className="profile-photo-stage profile-home-identity__heading">
                  <img
                    className="profile-stadium-player"
                    src="/brand/profile/S02.webp"
                    width="660"
                    height="880"
                    alt=""
                  />
                  <p className="profile-kicker">YOUR SPORTING IDENTITY</p>
                  <h2>My Profile</h2>
                  <p>Your game, your ride, your community.</p>
                </div>
                <div className="profile-home-identity__member">
                  <div className="profile-home-identity__art" aria-hidden="true" />
                  <div className="profile-home-identity__portrait">
                    <UserAvatar
                      displayName={savedPresentation.displayName}
                      src={resolveCanonicalUserPhotoUrl(
                        savedPresentation.photoUrl,
                        transport.baseUrl,
                      )}
                    />
                  </div>
                  <div>
                    <h1>{savedPresentation.displayName}</h1>
                    <p>@{savedPresentation.username}</p>
                    {profile ? <PassportBadges identities={profile.identities} /> : null}
                  </div>
                </div>
              </header>
            )}
            <nav
              className={`profile-command-rail${passport ? " profile-command-rail--passport" : ""}`}
              aria-label="Profile shortcuts"
            >
              <Link ref={editLink} to="?edit=1" state={{ fromProfile: true }}>
                <EditIcon aria-hidden="true" /> Edit Profile{" "}
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
              <Link to={passport ? "/profile" : "?view=passport"}>
                {passport ? (
                  <ChevronRightIcon className="profile-shortcut-back" aria-hidden="true" />
                ) : (
                  <TicketIcon aria-hidden="true" />
                )}
                {passport ? "My Profile" : "My Passport"}{" "}
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
              <Link to={DRIVER_REGISTRATION_PATH}>
                <CarIcon aria-hidden="true" /> Driver Card{" "}
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
              <Link to={`/profile/${encodeURIComponent(savedPresentation.username)}`}>
                <UsersIcon aria-hidden="true" /> Public Preview{" "}
                <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
              </Link>
            </nav>
            {profileStatus}
            {passport && <FootballRecords load={profileApi.playerMatchRecords} />}
            {passport && profile?.identities.includes("ATHLETE") ? (
              <AthleteIdentityCard presentation={savedPresentation} />
            ) : null}
            <ProfileContent me={me} profile={profile} featured={!passport} />
            <DriverRegistrationEntry featured={!passport} />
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
        <h3>{featured ? <UsersIcon aria-hidden="true" /> : null}My Teams</h3>
        {me.teams.length ? (
          <div className={memberClass}>
            {me.teams.map((team) => (
              <a href={`/teams/${team.id}`} key={team.id}>
                <strong>{team.name}</strong>
                <span>
                  {[
                    team.isPlayer ? "Player" : null,
                    ...team.responsibilities.map((role) =>
                      role === "COACH" ? "Coach" : "Assistant",
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </a>
            ))}
          </div>
        ) : (
          <p>No Team memberships yet.</p>
        )}
      </section>
      <section className={affiliationClass}>
        <h3>{featured ? <UsersIcon aria-hidden="true" /> : null}My HOOMA</h3>
        {me.communities.length ? (
          <div className={memberClass}>
            {me.communities.map((community) => (
              <div className="profile-responsibility-row" key={community.id}>
                <a href={`/hooma/${community.id}`}>
                  <strong>{community.name}</strong>
                  <span>
                    {community.role === "FOUNDER"
                      ? "Founder"
                      : community.role === "COACH"
                        ? "Coach"
                        : "Member"}
                  </span>
                </a>
                {community.role === "FOUNDER" ? (
                  <a
                    className={featured ? "profile-text-link" : "hooma-outline-control"}
                    href={`/hooma/${community.id}/edit`}
                    aria-label={`Manage ${community.name}`}
                  >
                    Manage
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p>No community memberships yet.</p>
        )}
      </section>
      {me.athletesCommunities?.length ? (
        <section className={affiliationClass}>
          <h3>{featured ? <UsersIcon aria-hidden="true" /> : null}Athletes Communities</h3>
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
            to="/gamers"
          >
            Manage game profiles
          </Link>
        ) : null}
        {canEnterPlatformControlRoom ? (
          <a className={featured ? "profile-text-link" : "admin-link"} href="/admin">
            Open Platform Control Room
          </a>
        ) : null}
      </div>
    </>
  );
}
