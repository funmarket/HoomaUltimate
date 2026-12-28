import { PlayPage, type PlayPlayerOverlayProps } from "@hooma/frontend/entries/events";
import { useHoomaTranslation } from "@hooma/ui/shell";
import { YellowCardIcon } from "@hooma/ui/cards";
import { UserCardSheet } from "../profile/UserCardSheet";

export function PlayRoute() {
  return <PlayPage PlayerOverlay={PlayUserCard} PersonOverlay={UserCardSheet} />;
}

function PlayUserCard({ listing, onClose, actions }: PlayPlayerOverlayProps) {
  const { t } = useHoomaTranslation("play");
  if (!listing.presentation) return null;

  return (
    <UserCardSheet presentation={listing.presentation} onClose={onClose} actions={actions}>
      {listing.pitchYellowCard ? (
        <p className="user-card__warning">
          <YellowCardIcon size={18} /> {t("pitchWarning")}
        </p>
      ) : null}
    </UserCardSheet>
  );
}
