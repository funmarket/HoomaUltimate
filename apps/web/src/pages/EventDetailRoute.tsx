import type { PlayMatchCreator } from "@hooma/contracts/events";
import { EventDetailPage } from "@hooma/frontend/entries/events";
import { UserCardSheet } from "../profile/UserCardSheet";

function CreatorCard({ creator, onClose }: { creator: PlayMatchCreator; onClose: () => void }) {
  return <UserCardSheet presentation={{ ...creator, bio: null }} onClose={onClose} />;
}

export function EventDetailRoutePage({ eventId }: { readonly eventId: string }) {
  return <EventDetailPage eventId={eventId} CreatorCard={CreatorCard} />;
}
