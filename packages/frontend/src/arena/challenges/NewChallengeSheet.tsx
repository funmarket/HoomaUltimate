import { useCallback, useMemo } from "react";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import type { ArenaOpenAudience } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { createArenaPublicApi } from "../arena-public-api";
import { arenaSport } from "../arena-sport";
import { ArenaSheet } from "../ArenaSheet";
import { athleteName, shortName } from "../athlete-name";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import "./new-challenge.css";

export type Against =
  | { readonly opponent: { readonly username: string; readonly name: string } }
  | { readonly audience: ArenaOpenAudience };

const WIDE: readonly { audience: ArenaOpenAudience; title: string; text: string }[] = [
  { audience: "EVERYONE", title: "Anyone", text: "Post it for everyone and choose who you fight." },
  {
    audience: "LINK",
    title: "A friend outside HOOMA",
    text: "Send them a link. They join by accepting.",
  },
];

/** Who do you want to beat: anyone, a friend by link, or one Gladiator. */
export function NewChallengeSheet({
  myUsername,
  onPick,
  onClose,
}: {
  readonly myUsername: string | undefined;
  readonly onPick: (against: Against) => void;
  readonly onClose: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      api.athletes({ sport: null, q: "", cursor }, signal),
    [api],
  );
  const list = usePublicList<ArenaAthlete>(load);
  const others = list.items?.filter(({ username }) => username !== myUsername) ?? [];
  return (
    <ArenaSheet title="New challenge" onClose={onClose}>
      <h3 className="new-challenge__ask">Who do you want to beat?</h3>
      {WIDE.map(({ audience, title, text }) => (
        <button
          key={audience}
          type="button"
          className="new-challenge__wide"
          data-tone={audience === "EVERYONE" ? "amber" : "purple"}
          onClick={() => onPick({ audience })}
        >
          <b>{title}</b>
          <small>{text}</small>
        </button>
      ))}
      <p className="new-challenge__or">Or a Gladiator</p>
      <ul className="arena-rows gladiator-tones">
        {others.map((athlete) => (
          <li key={athlete.username}>
            <GladiatorFace athlete={athlete} />
            <div className="arena-rows__who">
              <b dir="auto">{athleteName(athlete)}</b>
              <small>{athlete.sports.map(arenaSport).join(", ")}</small>
            </div>
            <button
              type="button"
              className="arena-cta"
              aria-label={`Pick ${athleteName(athlete)}`}
              onClick={() =>
                onPick({ opponent: { username: athlete.username, name: shortName(athlete) } })
              }
            >
              Pick
            </button>
          </li>
        ))}
      </ul>
      <PublicListFoot
        list={list}
        what="athletes"
        empty={others.length ? null : "No Gladiator to pick yet."}
      />
    </ArenaSheet>
  );
}
