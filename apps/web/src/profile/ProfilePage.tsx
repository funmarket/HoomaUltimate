import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useProfileText } from "./use-profile-text";
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { PlayerMatchRecords } from "@hooma/contracts/officiating";
import type { ProfileResponse } from "@hooma/contracts/profile";
import {
  PitchStandingNotice,
  TeamOffersPanel,
  createProfileApi,
  useHoomaFrontend,
  useVisibleSportingRead,
} from "@hooma/frontend/profile";
import { useAccount } from "../account/AccountProvider";
import { formatPassportLabel } from "./passport-labels";
import { AthleteIdentityCard } from "./AthleteIdentityCard";
import { NextMove } from "./NextMove";
import { ProfileEditor } from "./ProfileEditor";
import { FootballRecords } from "./passport/FootballRecords";
import { PassportDriverCard } from "./passport/PassportDriverCard";
import { PassportHead } from "./passport/PassportHead";
import { PassportList } from "./passport/PassportList";
import { PassportReferee } from "./passport/PassportReferee";
import { PassportShortcuts } from "./passport/PassportShortcuts";
import "./profile.css";
import "@fontsource/saira-semi-condensed/latin-700.css";

const whileLive = (records: PlayerMatchRecords) => records.liveMatches > 0;

export function ProfilePage() {
  const { t } = useProfileText();
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error, refresh } = useAccount();
  const location = useLocation();
  if (new URLSearchParams(location.search).get("refereeCenter") === "1")
    return <Navigate replace to="/referee/center/desk" />;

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
  const { t: commonText } = useHoomaTranslation("common");
  const { t } = useProfileText();
  const { transport } = useHoomaFrontend();
  const { refresh } = useAccount();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const editing = query.get("edit") === "1";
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
    <p className="status">{t("loadingProfile")}</p>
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
  return (
    <div className="hooma-lane--content">
      <section
        className="profile-page"
        aria-label={editing ? t("editProfile") : commonText("account.myProfile")}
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
          <OwnPassport
            me={me}
            profile={profile}
            loadRecords={profileApi.playerMatchRecords}
            status={profileStatus}
            profileFailed={Boolean(loadError)}
            editRef={editLink}
            onTeamAccepted={async () => {
              await refresh();
            }}
          />
        )}
      </section>
    </div>
  );
}

function OwnPassport({
  me,
  profile,
  loadRecords,
  status,
  profileFailed,
  editRef,
  onTeamAccepted,
}: {
  readonly me: MeResponse;
  readonly profile: ProfileResponse | null;
  readonly loadRecords: (signal: AbortSignal) => Promise<PlayerMatchRecords>;
  readonly status: ReactNode;
  readonly profileFailed: boolean;
  readonly editRef: Ref<HTMLAnchorElement>;
  readonly onTeamAccepted: () => Promise<void>;
}) {
  const records = useVisibleSportingRead(loadRecords, whileLive);
  const presentation = profile?.presentation ?? me.presentation;
  return (
    <>
      <PassportHead
        presentation={presentation}
        identities={profile?.identities}
        owner
        matches={records?.playedMatches ?? null}
        teams={me.teams.length}
      />
      <PassportShortcuts
        presentation={presentation}
        owner
        refereeHireAvailable={false}
        editRef={editRef}
      />
      <NextMove presentation={presentation} profile={profile} profileFailed={profileFailed} />
      <PassportDriverCard username={presentation.username} owner />
      {status}
      {profile?.identities.includes("REFEREE") ? (
        <PassportReferee presentation={presentation} owner hireAvailable={false} />
      ) : null}
      {records ? <FootballRecords records={records} /> : null}
      <ProfileContent me={me} />
      {profile?.identities.includes("ATHLETE") ? (
        <AthleteIdentityCard presentation={presentation} showPassportLink={false} />
      ) : null}
      {presentation.bio ? <p className="profile-bio">{presentation.bio}</p> : null}
      <PitchStandingNotice />
      <TeamOffersPanel onAccepted={onTeamAccepted} />
    </>
  );
}

/** The owner's memberships and the places they manage. */
export function ProfileContent({ me }: { me: MeResponse }) {
  const { t } = useProfileText();
  const canEnterPlatformControlRoom =
    me.platformRoles.includes("PLATFORM_ADMIN") || me.managerCapabilities.length > 0;

  return (
    <>
      <PassportList
        title={t("myTeams")}
        empty={me.teams.length ? undefined : t("noTeamMembershipsYet")}
      >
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
      </PassportList>
      <PassportList
        title={t("myHooma")}
        empty={me.communities.length ? undefined : t("noCommunityMembershipsYet")}
      >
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
                className="profile-text-link"
                href={`/hooma/${community.id}/edit`}
                aria-label={t("manageName", { name: community.name })}
              >
                {t("manage")}
              </a>
            ) : null}
          </div>
        ))}
      </PassportList>
      {me.athletesCommunities?.length ? (
        <PassportList title={t("athletesCommunities")}>
          {me.athletesCommunities.map((community) => (
            <div key={community.id} className="profile-responsibility-row">
              <strong>{community.name}</strong>
              <span>{formatPassportLabel(community.role)}</span>
            </div>
          ))}
        </PassportList>
      ) : null}
      {canEnterPlatformControlRoom ? (
        <div className="profile-utility-actions">
          <a className="profile-text-link" href="/admin">
            {t("openPlatformControlRoom")}
          </a>
        </div>
      ) : null}
    </>
  );
}
