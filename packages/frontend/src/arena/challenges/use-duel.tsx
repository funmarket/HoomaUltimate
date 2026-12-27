import { useHoomaFrontend } from "../../context";
import { shortName } from "../athlete-name";
import type { ArenaVisit } from "../use-athlete-actions";
import { useArenaForm } from "./use-arena-form";

type Rival = {
  readonly username: string;
  readonly displayName: string;
  readonly nickname: string | null;
};

/** Challenges the winner of a result, from wherever that result is shown. */
export function useDuel(
  { me, onSent }: Pick<ArenaVisit, "me" | "onSent">,
  /** Where a guest returns after signing in. */
  address: string,
) {
  const { authenticationHref } = useHoomaFrontend();
  const { begin, form } = useArenaForm(onSent);
  function duel(athlete: Rival) {
    if (athlete.username === me?.presentation.username) return null;
    const name = shortName(athlete);
    const words = `DUEL ${name.toUpperCase()}`;
    return (
      <div className="arena-actions">
        {me ? (
          <button
            type="button"
            className="arena-cta"
            onClick={() =>
              begin({ kind: "CHALLENGE", opponent: { username: athlete.username, name } })
            }
          >
            {words}
          </button>
        ) : (
          <a className="arena-cta" href={authenticationHref(address) ?? undefined}>
            {words}
          </a>
        )}
      </div>
    );
  }
  return { duel, form };
}
