import type { PlayMatchCreator } from "@hooma/contracts/events";
import { EventDetailPage } from "@hooma/frontend/entries/events";
import { useAccount } from "../account/AccountProvider";
import { PlayPlayerCard } from "../profile/PlayPlayerCard";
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

export function EventDetailRoutePage({ eventId }: { readonly eventId: string }) {
  const { me } = useAccount();
  return (
    <EventDetailPage
      key={JSON.stringify([me?.id, eventId])}
      eventId={eventId}
      CreatorCard={CreatorCard}
      PlayerCard={PlayPlayerCard}
      whistleViewer={me?.presentation.username}
    />
  );
}
