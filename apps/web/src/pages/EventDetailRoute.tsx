import type { PlayMatchCreator } from "@hooma/contracts/events";
import { EventDetailPage } from "@hooma/frontend/entries/events";
import { useAccount } from "../account/AccountProvider";
import { UserCardSheet } from "../profile/UserCardSheet";

function MatchUserCard({
  person,
  openWhistle,
  onClose,
}: {
  person: PlayMatchCreator;
  openWhistle: boolean;
  onClose: () => void;
}) {
  return (
    <UserCardSheet
      presentation={{ ...person, bio: null }}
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
      MatchUserCard={MatchUserCard}
      whistleViewer={me?.presentation.username}
    />
  );
}
