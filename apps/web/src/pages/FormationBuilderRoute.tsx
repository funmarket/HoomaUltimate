import { FormationBuilderPage } from "@hooma/frontend/entries/events";
import { useAccount } from "../account/AccountProvider";
import { PlayPlayerCard } from "../profile/PlayPlayerCard";

export function FormationBuilderRoutePage({ eventId }: { readonly eventId: string }) {
  const { me } = useAccount();
  return (
    <FormationBuilderPage
      key={JSON.stringify([me?.id, eventId])}
      eventId={eventId}
      PlayerCard={PlayPlayerCard}
    />
  );
}
