import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  createProfileApi,
  useHoomaFrontend,
  type CanonicalPublicProfile,
} from "@hooma/frontend/profile";
import { useAccount } from "../account/AccountProvider";
import { PitchOwnerProfileSection } from "./PitchOwnerProfileSection";
import { UserWhistlePanel } from "./UserWhistlePanel";
import { useProfileText } from "./use-profile-text";
import { PassportHead } from "./passport/PassportHead";
import { PassportList } from "./passport/PassportList";
import { PassportReferee } from "./passport/PassportReferee";
import { PassportShortcuts } from "./passport/PassportShortcuts";
import { PublicAthletePassport } from "./PublicAthletePassport";
import { PassportDriverCard } from "./passport/PassportDriverCard";
import "./profile.css";
import "@fontsource/saira-semi-condensed/latin-700.css";

export function PublicProfilePage({ username }: { username: string }) {
  return <PublicProfile key={username} username={username} />;
}

function PublicProfile({ username }: { username: string }) {
  const { t } = useProfileText();
  const { me } = useAccount();
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [profile, setProfile] = useState<CanonicalPublicProfile | null>(null);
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

  // A card or link that leads to yourself opens your own page, with your own controls.
  if (me?.presentation.username.toLowerCase() === normalizedUsername)
    return <Navigate replace to="/profile" />;

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingHoomaProfile")}</p>
      </div>
    );
  if (!profile) {
    return (
      <div className="hooma-lane--content">
        <section className="panel profile-inline-state">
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
      <section
        className="profile-page"
        aria-label={t("namedPublicProfile", { name: presentation.displayName })}
      >
        <PassportHead
          presentation={presentation}
          identities={profile.identities}
          owner={false}
          matches={null}
          teams={profile.teams.length}
        />
        <PassportShortcuts
          presentation={presentation}
          owner={false}
          refereeHireAvailable={!!profile.refereeHireAvailable}
        />
        <PassportDriverCard username={normalizedUsername} owner={false} />
        {profile.identities.includes("REFEREE") ? (
          <PassportReferee
            presentation={presentation}
            owner={false}
            hireAvailable={!!profile.refereeHireAvailable}
          />
        ) : null}
        {profile.teams.length ? (
          <PassportList title={t("teams")}>
            {profile.teams.map((team) => (
              <a href={`/teams/${encodeURIComponent(team.id)}`} key={team.id}>
                <strong>{team.name}</strong>
                <span>{t("player")}</span>
              </a>
            ))}
          </PassportList>
        ) : null}
        <PublicAthletePassport username={presentation.username} />
        {presentation.bio ? <p className="profile-bio">{presentation.bio}</p> : null}
        <PitchOwnerProfileSection key={normalizedUsername} username={normalizedUsername} />
        <UserWhistlePanel
          username={presentation.username}
          recipientName={presentation.displayName}
        />
      </section>
    </div>
  );
}
