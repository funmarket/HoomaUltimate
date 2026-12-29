import { useHoomaTranslation } from "@hooma/ui/i18n";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { PROFILE_IDENTITIES, type ProfileIdentity } from "@hooma/contracts/profile";
import { UserAvatar } from "@hooma/ui/media";
import {
  EditIcon,
  UsersIcon,
  resolveCanonicalUserPhotoUrl,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import {
  ProfileIcon,
  ProfileIdentityLabel,
  ProfileInterests,
  ProfilePortrait,
  ProfileStadiumHeading,
} from "../ProfileArtwork";
import { useProfileText } from "../use-profile-text";

export type PassportPresentation = {
  readonly displayName: string;
  readonly username: string;
  readonly photoUrl: string | null;
};

/** Heading, photo banner, identities and numbers: the same for the owner and everyone else. */
export function PassportHead({
  presentation,
  identities,
  owner,
  matches,
  teams,
}: {
  readonly presentation: PassportPresentation;
  /** Undefined until the owner's profile details arrive. */
  readonly identities: readonly ProfileIdentity[] | undefined;
  readonly owner: boolean;
  /** Null when HOOMA has no number to show. */
  readonly matches: number | null;
  readonly teams: number;
}) {
  const { t } = useProfileText();
  const { t: commonText } = useHoomaTranslation("common");
  const { transport } = useHoomaFrontend();
  const shown = owner
    ? PROFILE_IDENTITIES
    : PROFILE_IDENTITIES.filter((one) => identities?.includes(one));

  return (
    <>
      <div className="profile-home-identity">
        <ProfileStadiumHeading
          title={<h1>{owner ? commonText("account.myProfile") : t("publicProfile")}</h1>}
        >
          {owner ? t("yourGameYourRideYourCommunity") : null}
        </ProfileStadiumHeading>
        <ProfilePortrait
          avatar={
            <>
              <div className="profile-home-identity__portrait">
                <UserAvatar
                  displayName={presentation.displayName}
                  src={resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl)}
                />
              </div>
              {owner ? (
                <Link
                  className="profile-portrait-camera"
                  to="?edit=1#profile-photo"
                  state={{ fromProfile: true }}
                  aria-label={t("changeProfilePhoto")}
                >
                  <ProfileIcon name="camera" />
                </Link>
              ) : null}
            </>
          }
        >
          <div className="profile-portrait__name">
            <h2>{presentation.displayName}</h2>
            {owner ? (
              <Link
                to="?edit=1#profile-name"
                state={{ fromProfile: true }}
                aria-label={t("editDisplayName")}
              >
                <EditIcon aria-hidden="true" />
              </Link>
            ) : null}
          </div>
          <p className="profile-portrait__handle">@{presentation.username}</p>
          <ProfileInterests identities={identities ?? []} />
        </ProfilePortrait>
      </div>
      {identities && shown.length ? (
        <section className="profile-identities-panel" aria-label={t("hoomaIdentities")}>
          <header className="profile-panel-heading">
            <ProfileIcon name="identity" />
            <div>
              <h2>{t("hoomaIdentities")}</h2>
              {owner ? <p>{t("yourRolesAndPassionsOnHooma")}</p> : null}
            </div>
          </header>
          <ul className="profile-identity-chips">
            {shown.map((identity) => {
              const selected = identities.includes(identity);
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
        <PassportNumber icon={<ProfileIcon name="PLAYER" />} label={t("matches")} value={matches} />
        <PassportNumber icon={<UsersIcon aria-hidden="true" />} label={t("teams")} value={teams} />
        <PassportNumber icon={<ProfileIcon name="rating" />} label={t("rideRating")} value={null} />
        <PassportNumber
          icon={<UsersIcon aria-hidden="true" />}
          label={t("communityScore")}
          value={null}
        />
      </dl>
    </>
  );
}

function PassportNumber({
  icon,
  label,
  value,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly value: number | null;
}) {
  const { t } = useProfileText();
  return (
    <div>
      {icon}
      <dt>{label}</dt>
      <dd aria-label={value === null ? t("unavailable") : undefined}>{value ?? "—"}</dd>
    </div>
  );
}
