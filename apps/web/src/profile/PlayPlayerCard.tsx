import type { FormationRosterPlayer } from "@hooma/frontend/entries/events";
import { UserCardSheet } from "./UserCardSheet";

/** The User Card for a player tapped in a Play game's confirmed roster. */
export function PlayPlayerCard({
  player,
  onClose,
}: {
  readonly player: FormationRosterPlayer;
  readonly onClose: () => void;
}) {
  if (!player.presentation) return null;
  return (
    <UserCardSheet
      presentation={{ ...player.presentation, bio: null }}
      openWhistle={false}
      onClose={onClose}
    />
  );
}
