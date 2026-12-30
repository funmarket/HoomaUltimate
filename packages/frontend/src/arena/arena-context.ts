import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import type { ChallengeType } from "./challenges/arena-challenge-text";
import type { CanonicalPublicProfile } from "../profile-api";
import type { ArenaFormStart } from "./challenges/ArenaForm";

/** What a page of Arena asks for when it acts on a person. Loading the sheets is not its job. */
export type WhistleWindow = ComponentType<{
  readonly username: string;
  readonly displayName: string;
  readonly onClose: () => void;
  /** The look of the page it opens from, when that is not the app's own. */
  readonly tone?: "passport";
}>;

/** The existing public football Player Card supplied by the app shell. */
export type PlayerCardWindow = ComponentType<{
  readonly presentation: CanonicalPublicProfile["presentation"];
  readonly onClose: () => void;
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
  /** The one way anything in Arena is sent elsewhere. */
  readonly share: (what: Shared) => void;
};

export type Shared = {
  readonly heading?: string | undefined;
  readonly note?: string | undefined;
  /** What goes along with the link. */
  readonly message: string;
  /** Where it opens in HOOMA. */
  readonly path: string;
  /** Set when the card is words only, so there is nothing to save. */
  readonly noPicture?: boolean;
  /** The picture, drawn on the sheet and saved from there. */
  readonly card: ReactNode;
};

/** A new challenge with nobody named yet. */
export type NewStart = { readonly kind: "NEW"; readonly type?: ChallengeType | undefined };

export const ArenaContext = createContext<Arena | null>(null);

export function useArena(): Arena {
  const arena = useContext(ArenaContext);
  if (!arena) throw new Error("Arena actions are used outside Arena");
  return arena;
}
