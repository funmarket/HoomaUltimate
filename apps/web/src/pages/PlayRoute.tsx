import { PlayPage, type PlayPlayerOverlayProps } from "@hooma/frontend/entries/events";
import { useHoomaTranslation } from "@hooma/ui/shell";
import { YellowCardIcon } from "@hooma/ui/cards";
import { UserCardSheet } from "../profile/UserCardSheet";

export function PlayRoute() {
  return <PlayPage PlayerOverlay={PlayUserCard} />;
}

function PlayUserCard({ listing, onClose, actions }: PlayPlayerOverlayProps) {
  const { t } = useHoomaTranslation("play");
  if (!listing.presentation) return null;
  const { attended, recorded, rate } = listing.attendance;

  return (
    <UserCardSheet presentation={listing.presentation} onClose={onClose} actions={actions}>
      <section className="user-card__record" aria-label={t("matchRecord")}>
        <h3>{t("matchRecord")}</h3>
        <dl className="user-card__stats">
          <div>
            <dt>{t("attended")}</dt>
            <dd>{attended}</dd>
          </div>
          <div>
            <dt>{t("noShows")}</dt>
            <dd>{recorded - attended}</dd>
          </div>
          <div>
            <dt>{t("attendance")}</dt>
            <dd>{rate === null ? t("fewResults") : `${Math.round(rate * 100)}%`}</dd>
          </div>
        </dl>
        <p className="user-card__note">{t("resultCount", { count: recorded })}</p>
      </section>
      {listing.pitchYellowCard ? (
        <p className="user-card__warning">
          <YellowCardIcon size={18} /> {t("pitchWarning")}
        </p>
      ) : null}
    </UserCardSheet>
  );
}
