import { createContext, useContext, type ComponentType } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import type { ChallengeType } from "./challenges/arena-challenge-text";
import type { ArenaFormStart } from "./challenges/ArenaForm";

/** What a page of Arena asks for when it acts on a person. Loading the sheets is not its job. */
export type WhistleWindow = ComponentType<{
  readonly username: string;
  readonly displayName: string;
  readonly onClose: () => void;
  /** The look of the page it opens from, when that is not the app's own. */
  readonly tone?: "passport";
}>;

export type AthleteAction = {
  readonly label: string;
  /** Set for a guest: signing in, then back to this athlete. */
  readonly href: string | null;
  readonly act: () => void;
};

export type AthleteActions = {
  readonly challenge: AthleteAction;
  /** Null where the app offers no Whistle window. */
  readonly whistle: AthleteAction | null;
};

/** As much of a person as an action needs. */
export type Person = Pick<ArenaAthlete, "username" | "displayName" | "nickname">;

export type Choice = {
  /** The challenge the page is about, offered first. */
  readonly type?: ChallengeType | undefined;
  /** Where a guest returns after signing in; the page itself unless said. */
  readonly address?: string;
  readonly tone?: "passport";
};

type Arena = {
  readonly me: MeResponse | null;
  /** Opens a form, or first asks who it is against. */
  readonly begin: (start: ArenaFormStart | NewStart) => void;
  readonly actionsFor: (person: Person, choice?: Choice) => AthleteActions;
  /** Opens a person's Gladiator card; one not given whole is read first. */
  readonly openCard: (person: Person | ArenaAthlete, choice?: Choice) => void;
};

/** A new challenge with nobody named yet. */
export type NewStart = { readonly kind: "NEW"; readonly type?: ChallengeType | undefined };

export const ArenaContext = createContext<Arena | null>(null);

export function useArena(): Arena {
  const arena = useContext(ArenaContext);
  if (!arena) throw new Error("Arena actions are used outside Arena");
  return arena;
}
