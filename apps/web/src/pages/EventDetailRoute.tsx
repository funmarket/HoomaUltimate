import type { PlayMatchCreator } from "@hooma/contracts/events";
import type { FormationRosterPlayer } from "@hooma/frontend/entries/events";
import { EventDetailPage } from "@hooma/frontend/entries/events";
import { useAccount } from "../account/AccountProvider";
import { UserCardSheet } from "../profile/UserCardSheet";

function CreatorCard({
  creator,
  openWhistle,
  onClose,
}: {
  creator: PlayMatchCreator;
  openWhistle: boolean;
  onClose: () => void;
}) {
  return (
    <UserCardSheet
      presentation={{ ...creator, bio: null }}
      openWhistle={openWhistle}
      onClose={onClose}
    />
  );
}

function PlayerCard({ player, onClose }: { player: FormationRosterPlayer; onClose: () => void }) {
  if (!player.presentation) return null;
  return (
    <UserCardSheet
      presentation={{ ...player.presentation, bio: null }}
      openWhistle={false}
      onClose={onClose}
    />
  );
}

export function EventDetailRoutePage({ eventId }: { readonly eventId: string }) {
  const { me } = useAccount();
  return (
    <EventDetailPage
      key={JSON.stringify([me?.id, eventId])}
      eventId={eventId}
      CreatorCard={CreatorCard}
      PlayerCard={PlayerCard}
      whistleViewer={me?.presentation.username}
    />
  );
}
