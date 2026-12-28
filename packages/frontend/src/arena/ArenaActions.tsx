import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaAthlete, ArenaChallenge } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../context";
import { successNavigationState } from "../interaction-feedback";
import { arenaPath, challengeSlug } from "./arena-path";
import { createArenaPublicApi } from "./arena-public-api";
import { athleteName, shortName } from "./athlete-name";
import {
  ArenaContext,
  type Choice,
  type NewStart,
  type Person,
  type WhistleWindow,
  type AthleteActions,
  type Shared,
} from "./arena-context";
import type { ArenaFormStart } from "./challenges/ArenaForm";
import { CHALLENGE_TYPES, type ChallengeType } from "./challenges/arena-challenge-text";
import { NewChallengeSheet } from "./challenges/NewChallengeSheet";
import { useArenaForm } from "./challenges/use-arena-form";
import { GladiatorSheet } from "./gladiators/GladiatorSheet";
import { ShareSheet } from "./share/ShareSheet";

const isWhole = (person: Person | ArenaAthlete): person is ArenaAthlete => "sports" in person;
/** Someone only known by the address: HOOMA checks they are in Arena when the form is sent. */
const stranger = (username: string): Person => ({
  username,
  displayName: `@${username}`,
  nickname: null,
});

/**
 * Duel, Whistle, the Gladiator card and a new challenge, the same wherever a person is shown.
 * One of each for all of Arena, so no page carries its own.
 */
export function ArenaActions({
  me,
  Whistle,
  children,
}: {
  readonly me: MeResponse | null;
  /** The app's own Whistle conversation with one person. */
  readonly Whistle?: WhistleWindow | undefined;
  readonly children: ReactNode;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useSearchParams();
  const { transport, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const [whistled, setWhistled] = useState<(Person & { tone?: "passport" }) | null>(null);
  const [asking, setAsking] = useState<NewStart | null>(null);
  const [card, setCard] = useState<{ athlete: ArenaAthlete; choice: Choice } | null>(null);
  const forms = useArenaForm({
    onDone: (challenge: ArenaChallenge) =>
      void navigate(arenaPath.challenges(challenge.id), {
        state: successNavigationState(`Challenge sent to @${challenge.challenged.username}.`),
      }),
    onPosted: (post) => void navigate(arenaPath.open(post.id), { state: { share: true } }),
  });

  const [shared, share] = useState<Shared | null>(null);

  function begin(start: ArenaFormStart | NewStart) {
    if (start.kind === "NEW") setAsking(start);
    else forms.begin(start);
  }

  const challenge = (person: Person, type?: ChallengeType) =>
    forms.begin({
      kind: "CHALLENGE",
      type,
      opponent: { username: person.username, name: shortName(person) },
    });

  function actionsFor(person: Person, choice: Choice = {}): AthleteActions {
    const { type, address = pathname, tone } = choice;
    const action = (name: "challenge" | "whistle", label: string, act: () => void) => {
      const back = new URLSearchParams({ [name]: person.username });
      if (name === "challenge" && type) back.set("type", challengeSlug(type));
      return {
        label,
        href: me ? null : authenticationHref(`${address}?${back}`),
        act,
      };
    };
    return {
      challenge: action("challenge", "Duel", () => challenge(person, type)),
      whistle: Whistle
        ? action("whistle", "Whistle", () => setWhistled({ ...person, ...(tone ? { tone } : {}) }))
        : null,
    };
  }

  const openCard = (person: Person | ArenaAthlete, choice: Choice = {}) => {
    if (isWhole(person)) return setCard({ athlete: person, choice });
    void api.gladiator(person.username, new AbortController().signal).then(
      (athlete) => setCard({ athlete, choice }),
      // They no longer show a card: there is nothing to open.
      () => undefined,
    );
  };

  // A guest who pressed a button comes back here signed in: carry on with that person, once.
  const wanted = query.get("challenge") ?? query.get("whistle");
  useEffect(() => {
    if (!me || !wanted) return;
    const toWhistle = query.has("whistle");
    const type = CHALLENGE_TYPES.find((one) => challengeSlug(one) === query.get("type"));
    setQuery({}, { replace: true });
    if (wanted === me.presentation.username) return;
    void api
      .gladiator(wanted, new AbortController().signal)
      .catch(() => stranger(wanted))
      .then((person) => (toWhistle ? setWhistled(person) : challenge(person, type)));
  }, [me, wanted]);

  return (
    <ArenaContext.Provider value={{ me, begin, actionsFor, openCard, share }}>
      {children}
      {asking ? (
        <NewChallengeSheet
          myUsername={me?.presentation.username}
          onClose={() => setAsking(null)}
          onPick={(to) => {
            setAsking(null);
            forms.begin({ kind: "CHALLENGE", type: asking.type, ...to });
          }}
        />
      ) : null}
      {card ? (
        <GladiatorSheet
          athlete={card.athlete}
          own={card.athlete.username === me?.presentation.username}
          actions={actionsFor(card.athlete, card.choice)}
          onClose={() => setCard(null)}
        />
      ) : null}
      {forms.form}
      {shared ? <ShareSheet what={shared} onClose={() => share(null)} /> : null}
      {whistled && Whistle ? (
        <Suspense fallback={null}>
          <Whistle
            username={whistled.username}
            displayName={athleteName(whistled)}
            onClose={() => setWhistled(null)}
            {...(whistled.tone ? { tone: whistled.tone } : {})}
          />
        </Suspense>
      ) : null}
    </ArenaContext.Provider>
  );
}
