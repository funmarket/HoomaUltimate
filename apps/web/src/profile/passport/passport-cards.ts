import { refereeHireHref } from "@hooma/frontend/profile";

export type PassportCard = {
  readonly id: "edit" | "player" | "referee";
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
  if (owner) return [{ id: "edit", href: "/profile?edit=1" }];
  return refereeHireAvailable
    ? [player, { id: "referee", href: refereeHireHref(username) }]
    : [player];
}
