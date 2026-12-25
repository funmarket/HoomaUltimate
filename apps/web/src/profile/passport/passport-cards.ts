import { arenaPath, refereeHireHref } from "@hooma/frontend/profile";
import { DRIVER_REGISTRATION_PATH } from "../driver-registration-path";

export type PassportCard = {
  readonly id: "edit" | "player" | "driver" | "referee" | "gladiator";
  /** Null opens the card on this page. */
  readonly href: string | null;
};

/** The Passport buttons that open something for this viewer. */
export function passportCards({
  owner,
  username,
  refereeHireAvailable,
}: {
  readonly owner: boolean;
  readonly username: string;
  readonly refereeHireAvailable: boolean;
}): readonly PassportCard[] {
  const player: PassportCard = { id: "player", href: null };
  if (owner)
    return [
      { id: "edit", href: "/profile?edit=1" },
      player,
      { id: "driver", href: DRIVER_REGISTRATION_PATH },
      { id: "referee", href: "/referee/center/desk" },
      { id: "gladiator", href: arenaPath.athlete(username) },
    ];
  return refereeHireAvailable
    ? [player, { id: "referee", href: refereeHireHref(username) }]
    : [player];
}
