import type { ArenaAthlete } from "@hooma/contracts/arena";

type Named = Pick<ArenaAthlete, "nickname" | "displayName">;

/** What Arena calls an athlete. */
export const athleteName = (athlete: Named) => athlete.nickname || athlete.displayName;

/** Short enough for a poster and a button: the nickname, or the first name. */
export const shortName = ({ nickname, displayName }: Named) =>
  nickname || displayName.trim().split(/\s+/)[0] || displayName;
