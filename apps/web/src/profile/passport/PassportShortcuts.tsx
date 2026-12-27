import { useState, type ReactNode, type Ref } from "react";
import { Link } from "react-router-dom";
import {
  CarIcon,
  ChevronRightIcon,
  EditIcon,
  type CanonicalPublicProfile,
} from "@hooma/frontend/profile";
import { ProfileIcon } from "../ProfileArtwork";
import { UserCardSheet } from "../UserCardSheet";
import { useProfileText } from "../use-profile-text";
import { passportCards, type PassportCard } from "./passport-cards";

const labels = {
  edit: "editProfile",
  player: "playerCard",
  driver: "driverCard",
  referee: "refereeCenter",
  gladiator: "athletePassport",
} as const satisfies Record<PassportCard["id"], string>;

const icons: Record<PassportCard["id"], ReactNode> = {
  edit: <EditIcon aria-hidden="true" />,
  player: <ProfileIcon name="card" />,
  driver: <CarIcon aria-hidden="true" />,
  referee: <ProfileIcon name="REFEREE" />,
  gladiator: <ProfileIcon name="ATHLETE" />,
};

export function PassportShortcuts({
  presentation,
  owner,
  refereeHireAvailable,
  editRef,
}: {
  readonly presentation: CanonicalPublicProfile["presentation"];
  readonly owner: boolean;
  readonly refereeHireAvailable: boolean;
  readonly editRef?: Ref<HTMLAnchorElement> | undefined;
}) {
  const { t } = useProfileText();
  const [cardOpen, setCardOpen] = useState(false);
  const cards = passportCards({ owner, username: presentation.username, refereeHireAvailable });

  return (
    <>
      <nav className="profile-command-rail" aria-label={t("profileShortcuts")}>
        {cards.map(({ id, href }) => {
          const content = (
            <>
              {icons[id]}
              <span>{t(labels[id])}</span>
              <ChevronRightIcon className="profile-command-rail__arrow" aria-hidden="true" />
            </>
          );
          return href === null ? (
            <button
              key={id}
              type="button"
              data-card={id}
              aria-haspopup="dialog"
              onClick={() => setCardOpen(true)}
            >
              {content}
            </button>
          ) : (
            <Link
              key={id}
              data-card={id}
              to={href}
              {...(id === "edit" ? { ref: editRef, state: { fromProfile: true } } : {})}
            >
              {content}
            </Link>
          );
        })}
      </nav>
      {cardOpen ? (
        <UserCardSheet
          presentation={presentation}
          onClose={() => setCardOpen(false)}
          showProfileLink={false}
        />
      ) : null}
    </>
  );
}
