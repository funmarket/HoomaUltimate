import { PitchOwnerProfileSection } from "./PitchOwnerProfileSection";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ProfileResponse } from "@hooma/contracts/profile";
import {
  PitchStandingNotice,
  TeamOffersPanel,
  createProfileApi,
  createRideApi,
  useHoomaFrontend,
} from "@hooma/frontend";
import { useAccount } from "../account/AccountProvider";
import { PassportHeader } from "./PassportHeader";
import { ProfileEditor } from "./ProfileEditor";
const RideDriverVehicleEditor = lazy(() =>
  import("./RideDriverVehicleEditor").then((module) => ({
    default: module.RideDriverVehicleEditor,
  })),
);

function DriverRegistrationEntry({
  rideApi,
  profileApi,
}: {
  rideApi: ReturnType<typeof createRideApi>;
  profileApi: ReturnType<typeof createProfileApi>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="profile-driver-entry" aria-label="Drive With HOOMA">
      <h2>Drive With HOOMA</h2>
      <button
        type="button"
        className="profile-driver-entry__action"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Close Driver Card" : "Create or manage Driver Card"}
      </button>
      {open ? (
        <Suspense fallback={<p role="status">Opening Driver Card…</p>}>
          <RideDriverVehicleEditor rideApi={rideApi} profileApi={profileApi} />
        </Suspense>
      ) : null}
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
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const location = useLocation();
  const navigate = useNavigate();
  const editing = new URLSearchParams(location.search).get("edit") === "1";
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
      <section className="profile-page">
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
              <DriverRegistrationEntry rideApi={rideApi} profileApi={profileApi} />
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
            <PassportHeader
              presentation={savedPresentation}
              identities={profile?.identities}
              player={profile?.player}
            />
            <div className="profile-actions">
              <Link
                ref={editLink}
                className="hooma-outline-control hooma-outline-control--primary"
                to="?edit=1"
                state={{ fromProfile: true }}
              >
                Edit Profile
              </Link>
              <Link
                className="hooma-outline-control"
                to={`/profile/${encodeURIComponent(savedPresentation.username)}`}
              >
                Public Preview
              </Link>
            </div>
            {profileStatus}
            <ProfileContent me={me} profile={profile} />
            <DriverRegistrationEntry rideApi={rideApi} profileApi={profileApi} />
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
}: {
  me: MeResponse;
  profile?: ProfileResponse | null;
}) {
  const presentation = profile?.presentation ?? me.presentation;
  const canEnterPlatformControlRoom =
    me.platformRoles.includes("PLATFORM_ADMIN") || me.managerCapabilities.length > 0;

  return (
    <>
      {presentation.bio ? <p className="public-profile-bio">{presentation.bio}</p> : null}

      <section className="panel">
        <h3>My Teams</h3>
        {me.teams.length ? (
          <div className="profile-links">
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
      <section className="panel">
        <h3>My HOOMA</h3>
        {me.communities.length ? (
          <div className="profile-links">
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
                    className="hooma-outline-control"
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
      {profile?.identities.includes("GAMER") ? (
        <Link className="hooma-outline-control profile-utility-link" to="/gamers">
          Manage game profiles
        </Link>
      ) : null}
      {canEnterPlatformControlRoom ? (
        <a className="admin-link" href="/admin">
          Open Platform Control Room
        </a>
      ) : null}
    </>
  );
}
