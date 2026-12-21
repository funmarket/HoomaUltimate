import type { PlayMatchCreator } from "@hooma/contracts/events";
import { EventDetailPage } from "@hooma/frontend/entries/events";
import { useAccount } from "../account/AccountProvider";
import { InviteAccountCard } from "../auth/AuthApp";
import { UserCardSheet } from "../profile/UserCardSheet";
import { createTelegramRuntime } from "../telegram/runtime";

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
      whistleViewer={me?.presentation.username}
      // Telegram accounts come from the Telegram identity, so there is no sign-up form there.
      refereeSignupCard={
        createTelegramRuntime().initData
          ? undefined
          : (handle, done) => <InviteAccountCard handle={handle} onDone={done} />
      }
    />
  );
}
