import { PlayPage, type PlayPlayerOverlayProps } from "@hooma/frontend/entries/events";
import { YellowCardIcon } from "@hooma/ui/cards";
import { UserCardSheet } from "../profile/UserCardSheet";

export function PlayRoute() {
  return <PlayPage PlayerOverlay={PlayUserCard} />;
}

function PlayUserCard({ listing, onClose, actions }: PlayPlayerOverlayProps) {
  if (!listing.presentation) return null;
  const { attended, recorded, rate } = listing.attendance;

  return (
    <UserCardSheet presentation={listing.presentation} onClose={onClose} actions={actions}>
      <section className="user-card__record" aria-label="Play match record">
        <h3>Play match record</h3>
        <dl className="user-card__stats">
          <div>
            <dt>Attended</dt>
            <dd>{attended}</dd>
          </div>
          <div>
            <dt>No-shows</dt>
            <dd>{recorded - attended}</dd>
          </div>
          <div>
            <dt>Attendance</dt>
            <dd>{rate === null ? "Too few results" : `${Math.round(rate * 100)}%`}</dd>
          </div>
        </dl>
        <p className="user-card__note">
          {recorded} recorded {recorded === 1 ? "outcome" : "outcomes"}
        </p>
      </section>
      {listing.pitchYellowCard ? (
        <p className="user-card__warning">
          <YellowCardIcon size={18} /> Previous no-show · Pitch warning
        </p>
      ) : null}
    </UserCardSheet>
  );
}
