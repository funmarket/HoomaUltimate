import type { ChallengeType } from "./challenges/arena-challenge-text";

/** PUSH_UPS_60_SECONDS_V1 reads push-ups-60-seconds in an address. */
export const challengeSlug = (type: ChallengeType) =>
  type
    .replace(/_V\d+$/, "")
    .toLowerCase()
    .replaceAll("_", "-");

/** Every address inside Arena, written only here. */
export const arenaPath = {
  gladiators: () => "/arena/gladiators",
  athlete: (username: string) => `/arena/athletes/${encodeURIComponent(username)}`,
  challenges: (id?: string) =>
    id ? `/arena/challenges/${encodeURIComponent(id)}` : "/arena/challenges",
  /** The member's own challenges, and everyone's decided ones. */
  mine: () => "/arena/challenges/mine",
  results: () => "/arena/challenges/results",
  catalogue: (type?: ChallengeType) =>
    type ? `/arena/catalogue/${challengeSlug(type)}` : "/arena/catalogue",
  /** A challenge that looks for an opponent: what a post and a friend link lead to. */
  open: (id: string) => `/arena/open/${encodeURIComponent(id)}`,
  teamFixtures: () => "/arena/challenges/teams",
  ranks: () => "/arena/ranks",
  training: () => "/arena/training",
  live: (id?: string) => (id ? `/arena/live/${encodeURIComponent(id)}` : "/arena/live"),
  liveBattles: () => "/arena/live/battles",
  /** Athletes who train, teach or give advice live, and one of them. */
  liveTraining: (id?: string) =>
    id ? `/arena/live/training/${encodeURIComponent(id)}` : "/arena/live/training",
};
