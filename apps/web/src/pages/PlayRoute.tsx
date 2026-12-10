import { PlayPage, type PlayPlayerOverlayProps } from "@hooma/frontend";
import { YellowCardIcon } from "@hooma/ui";
import { UserCardSheet } from "../profile/UserCardSheet";

export function PlayRoute() {
  return <PlayPage PlayerOverlay={PlayUserCard} />;
}

function PlayUserCard({ listing, onClose, action }: PlayPlayerOverlayProps) {
  if (!listing.presentation) return null;
  const { attended, recorded, rate } = listing.attendance;

  return (
    <UserCardSheet presentation={listing.presentation} onClose={onClose} action={action}>
      <section className="user-card-sheet__record" aria-label="Play match record">
        <h3>Play match record</h3>
        <dl className="user-card-sheet__stats">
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
        <p className="muted">
          {recorded} recorded {recorded === 1 ? "outcome" : "outcomes"}
        </p>
      </section>
      {listing.pitchYellowCard ? (
        <p className="play-player-card__yellow-card">
          <YellowCardIcon size={18} /> Previous no-show · Pitch warning
        </p>
      ) : null}
    </UserCardSheet>
  );
}
