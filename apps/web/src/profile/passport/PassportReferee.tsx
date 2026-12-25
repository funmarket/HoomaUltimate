import { Link } from "react-router-dom";
import { UserAvatar } from "@hooma/ui/media";
import {
  refereeHireHref,
  resolveCanonicalUserPhotoUrl,
  useHoomaFrontend,
} from "@hooma/frontend/profile";
import { ProfileIcon } from "../ProfileArtwork";
import { useProfileText } from "../use-profile-text";
import type { PassportPresentation } from "./PassportHead";

export function PassportReferee({
  presentation,
  owner,
  hireAvailable,
}: {
  readonly presentation: PassportPresentation;
  readonly owner: boolean;
  readonly hireAvailable: boolean;
}) {
  const { t, language } = useProfileText();
  const { transport } = useHoomaFrontend();
  return (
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
          src={resolveCanonicalUserPhotoUrl(presentation.photoUrl, transport.baseUrl)}
          displayName={presentation.displayName}
        />
        <div>
          <strong dir="auto">{presentation.displayName}</strong>
          <p dir="auto">@{presentation.username}</p>
        </div>
      </div>
      {owner ? (
        <>
          <Link className="profile-context-link" to="/referee/center/desk">
            {t("refereeCenter")} <span aria-hidden="true">›</span>
          </Link>
          <Link className="profile-context-link" to="?edit=1" state={{ fromProfile: true }}>
            {t("editRefereeIdentity")} <span aria-hidden="true">›</span>
          </Link>
        </>
      ) : hireAvailable ? (
        <Link
          className="profile-context-link"
          dir="auto"
          to={refereeHireHref(presentation.username)}
        >
          {language === "ar" ? "اطلب حكم" : "Hire"} <span aria-hidden="true">›</span>
        </Link>
      ) : null}
    </section>
  );
}
