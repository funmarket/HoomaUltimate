import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { agreedText } from "../challenges/arena-challenge-text";
import { ChallengePoster } from "../challenges/ChallengePoster";
import { NOBODY } from "./open-text";

export const OpenPoster = ({ post }: { readonly post: ArenaOpenChallenge }) => (
  <ChallengePoster left={post.challenger} right={NOBODY} label={agreedText(post)} />
);
