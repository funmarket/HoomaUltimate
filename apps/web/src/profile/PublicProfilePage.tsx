import { useProfileText } from "./use-profile-text";
import { PitchOwnerProfileSection } from "./PitchOwnerProfileSection";
import { useEffect, useMemo, useState } from "react";
import {
  createProfileApi,
  createRideApi,
  resolveApiPathUrl,
  refereeHireHref,
  useHoomaFrontend,
  type CanonicalPublicProfile,
} from "@hooma/frontend/profile";
import type { RideDriverPublicProfile } from "@hooma/contracts/rides";
import { useAccount } from "../account/AccountProvider";
import { PassportHeader } from "./PassportHeader";
import { UserWhistlePanel } from "./UserWhistlePanel";
import "./profile.css";
import "./ride-driver-profile.css";

export function PublicProfilePage({ username }: { username: string }) {
  return <PublicProfile key={username} username={username} />;
}

function PublicProfile({ username }: { username: string }) {
  const { t, language } = useProfileText();
  const { me, loading: accountLoading } = useAccount();
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [profile, setProfile] = useState<CanonicalPublicProfile | null>(null);
  const [rideProfile, setRideProfile] = useState<RideDriverPublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | true>("");
  const normalizedUsername = useMemo(() => username.trim().toLowerCase(), [username]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void profileApi
      .publicByUsername(normalizedUsername)
      .then((value) => {
        if (active) setProfile(value);
      })
      .catch((reason) => {
        if (active) {
          setProfile(null);
          setError(reason instanceof Error ? reason.message : true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [normalizedUsername, profileApi]);

  useEffect(() => {
    let active = true;
    void rideApi.getPublicDriverProfile(normalizedUsername).then(
      (value) => {
        if (active) setRideProfile(value);
      },
      () => {
        if (active) setRideProfile(null);
      },
    );
    return () => {
      active = false;
    };
  }, [normalizedUsername, rideApi]);

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingHoomaProfile")}</p>
      </div>
    );
  if (!profile) {
    return (
      <div className="hooma-lane--content">
        <section className="panel public-profile-state">
          <strong>{t("hoomaProfileUnavailable")}</strong>
          <span>
            {error === true
              ? t("unableToLoadHoomaProfile")
              : error || t("thisHoomaProfileCouldNotBeFound")}
          </span>
          <a href="/">{t("backToHooma")}</a>
        </section>
      </div>
    );
  }

  const { presentation } = profile;

  return (
    <div className="hooma-lane--content">
      <section className="public-profile-page">
        <PassportHeader
          presentation={presentation}
          identities={profile.identities}
          player={profile.player}
          hoomaScore={profile.scoreHasOutcomes ? profile.player?.overallRating : null}
        />

        {profile.refereeHireAvailable &&
        !accountLoading &&
        me?.presentation?.username !== presentation.username ? (
          <a
            className="profile-context-link"
            dir="auto"
            href={refereeHireHref(presentation.username)}
          >
            {language === "ar" ? "اطلب حكم" : "Hire"}
          </a>
        ) : null}

        {presentation.bio ? <p className="public-profile-bio">{presentation.bio}</p> : null}

        {rideProfile && (rideProfile.driverStatus || rideProfile.vehicle) ? (
          <section className="panel public-profile-ride" aria-label={t("rideProfile")}>
            <h2>{t("driveWithHooma")}</h2>
            {rideProfile.driverStatus ? (
              <p>
                {t("rideDriver")} <span className="muted">{t("basedOnPastRideActivity")}</span>
              </p>
            ) : null}
            {rideProfile.vehicle ? (
              <div className="public-profile-ride__vehicle">
                {rideProfile.vehicle.photoUrl ? (
                  <img
                    src={
                      resolveApiPathUrl(rideProfile.vehicle.photoUrl, transport.baseUrl) ??
                      undefined
                    }
                    alt={t("vehicle")}
                    loading="lazy"
                  />
                ) : null}
                <p>
                  <strong>
                    {[rideProfile.vehicle.year, rideProfile.vehicle.make, rideProfile.vehicle.model]
                      .filter(Boolean)
                      .join(" ")}
                  </strong>
                  {rideProfile.vehicle.color ? <span> · {rideProfile.vehicle.color}</span> : null}
                </p>
              </div>
            ) : null}
          </section>
        ) : null}

        {profile.teams.length ? (
          <section className="panel public-profile-teams">
            <h2>{t("teamMemberships")}</h2>
            <div className="public-profile-team-list">
              {profile.teams.map((team) => (
                <a href={`/teams/${encodeURIComponent(team.id)}`} key={team.id}>
                  <span className="public-profile-team-badge" aria-hidden="true">
                    {team.badgeUrl ? <img src={team.badgeUrl} alt="" /> : team.name.slice(0, 1)}
                  </span>
                  <strong>{team.name}</strong>
                </a>
              ))}
            </div>
          </section>
        ) : null}

        <PitchOwnerProfileSection key={normalizedUsername} username={normalizedUsername} />

        <section className="panel public-profile-contact">
          <h2>Whistle</h2>
          <UserWhistlePanel
            username={presentation.username}
            recipientName={presentation.displayName}
          />
        </section>
      </section>
    </div>
  );
}
