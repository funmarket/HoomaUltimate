import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { shortName } from "../athlete-name";
import { agreedText, whenText } from "../challenges/arena-challenge-text";

/** Who stands on the other side of the poster until somebody does. */
export const NOBODY = { displayName: "You?", nickname: "You?", photoUrl: null, mark: "?" };

export const openNote = ({ startsAt, decidedBy }: ArenaOpenChallenge) =>
  startsAt
    ? `${whenText(startsAt)}${decidedBy === "CROWD" ? " · live" : ""}`
    : "They confirm the score themselves";

/** What travels with its link. */
export const openMessage = (post: ArenaOpenChallenge) =>
  `${shortName(post.challenger)} on HOOMA: ${agreedText(post)}. Who takes it?`;

export const takenText = (name: string) => `You're in. ${name} chooses who to fight.`;
