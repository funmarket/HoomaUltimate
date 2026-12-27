import type { ArenaRuleSet } from "@hooma/contracts/arena";

/** PUSH_UPS_60_SECONDS_V1 reads push-ups-60-seconds in an address. */
export const challengeSlug = (ruleSet: ArenaRuleSet) =>
  ruleSet
    .replace(/_V\d+$/, "")
    .toLowerCase()
    .replaceAll("_", "-");

/** Every address inside Arena, written only here. */
export const arenaPath = {
  gladiators: () => "/arena",
  athlete: (username: string) => `/arena/athletes/${encodeURIComponent(username)}`,
  challenges: (id?: string) =>
    id ? `/arena/challenges/${encodeURIComponent(id)}` : "/arena/challenges",
  /** The member's own challenges, and everyone's decided ones. */
  mine: () => "/arena/challenges/mine",
  results: () => "/arena/challenges/results",
  catalogue: (ruleSet?: ArenaRuleSet) =>
    ruleSet ? `/arena/catalogue/${challengeSlug(ruleSet)}` : "/arena/catalogue",
  ranks: () => "/arena/ranks",
  training: () => "/arena/training",
  live: (id?: string) => (id ? `/arena/live/${encodeURIComponent(id)}` : "/arena/live"),
};
