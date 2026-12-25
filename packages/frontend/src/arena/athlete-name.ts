import type { ArenaAthlete } from "@hooma/contracts/arena";

/** What Arena calls an athlete. */
export const athleteName = (athlete: Pick<ArenaAthlete, "nickname" | "displayName">) =>
  athlete.nickname || athlete.displayName;
