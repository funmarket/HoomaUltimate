import type { PlayMatchCreator } from "@hooma/contracts/events";
import { EventDetailPage } from "@hooma/frontend/entries/events";
import { useAccount } from "../account/AccountProvider";
import { PlayPlayerCard } from "../profile/PlayPlayerCard";
import { UserCardSheet } from "../profile/UserCardSheet";
import { UserWhistleSheet } from "../profile/UserWhistleSheet";

type CreatorSheetProps = { readonly creator: PlayMatchCreator; readonly onClose: () => void };

function CreatorCard({ creator, onClose }: CreatorSheetProps) {
  return <UserCardSheet presentation={{ ...creator, bio: null }} onClose={onClose} />;
}

function CreatorWhistle({ creator, onClose }: CreatorSheetProps) {
  return (
    <UserWhistleSheet
      username={creator.username}
      displayName={creator.displayName}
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
      CreatorWhistle={CreatorWhistle}
      PlayerCard={PlayPlayerCard}
      whistleViewer={me?.presentation.username}
    />
  );
}
