import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useHoomaFrontend } from "../../context";
import "../arena-parts.css";
import { arenaPath } from "../arena-path";
import { shortName } from "../athlete-name";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { agreedText } from "./arena-challenge-text";
import { challengeRow, sidesOf } from "./challenge-stage";
import { ChallengeSheet } from "./ChallengeSheet";
import type { BattlesContext } from "../open/use-my-open";
import { MyPosts } from "../open/MyPosts";

/** The member's own challenges, one clear step on each. The one in the address stands open. */
export function MyChallenges({ signedIn }: { readonly signedIn: boolean }) {
  const { authenticationHref } = useHoomaFrontend();
  const { challengeId } = useParams();
  const list = useOutletContext<BattlesContext>();
  return (
    <section aria-label="My challenges">
      <header className="arena-head arena-canvas">
        <h2>My challenges</h2>
      </header>
      {signedIn ? (
        <Rows list={list} openId={challengeId ?? null} />
      ) : (
        <div className="arena-actions">
          <a
            className="arena-cta"
            href={
              authenticationHref(
                challengeId ? arenaPath.challenges(challengeId) : arenaPath.mine(),
              ) ?? undefined
            }
          >
            SIGN IN TO SEE YOURS
          </a>
        </div>
      )}
    </section>
  );
}

function Rows({ list, openId }: { readonly list: BattlesContext; readonly openId: string | null }) {
  const navigate = useNavigate();
  const { api, items, keep, error } = list;
  const [missingId, setMissingId] = useState<string | null>(null);

  // Read again each time it is opened: the other athlete may have answered in between, and a
  // notice can lead to one that is older than this list, or not theirs.
  useEffect(() => {
    if (!openId) return;
    const abort = new AbortController();
    void api.get(openId, abort.signal).then(
      (found) => {
        if (!abort.signal.aborted) keep(found);
      },
      () => {
        if (!abort.signal.aborted) setMissingId(openId);
      },
    );
    return () => abort.abort();
  }, [api, keep, openId]);

  const open = openId ? items?.find(({ id }) => id === openId) : undefined;
  return (
    <>
      {open ? (
        <ChallengeSheet
          key={open.id}
          api={api}
          challenge={open}
          onChanged={(changed) => {
            keep(changed);
            if (changed.id === open.id) return;
            // Another time makes a new challenge, and answers this one.
            void api.get(open.id).then(keep, () => undefined);
            void navigate(arenaPath.challenges(changed.id), { replace: true });
          }}
          onClose={() => void navigate(arenaPath.mine(), { replace: true })}
        />
      ) : openId && missingId === openId ? (
        <p className="arena-canvas arena-note" role="status">
          That challenge is not here any more, or it is not yours.
        </p>
      ) : null}
      <MyPosts open={list.open} />
      {items?.length ? (
        <ul className="arena-rows gladiator-tones">
          {items.map((challenge) => {
            const { opponent } = sidesOf(challenge);
            const { says, action, mine } = challengeRow(challenge);
            const name = shortName(opponent);
            return (
              <li key={challenge.id} data-challenge={challenge.id}>
                <GladiatorFace athlete={opponent} />
                <div className="arena-rows__who">
                  <b dir="auto">{name}</b>
                  <small>
                    {agreedText(challenge)} · {says}
                  </small>
                </div>
                <Link
                  className={mine ? "arena-cta" : "arena-quiet"}
                  aria-label={`${action}: ${name}, ${agreedText(challenge)}`}
                  to={arenaPath.challenges(challenge.id)}
                >
                  {action}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      {error ? (
        <div className="arena-canvas arena-note" role="alert">
          <p>{error}</p>
          <button type="button" className="arena-link" onClick={list.retry}>
            Try again
          </button>
        </div>
      ) : items === null ? (
        <p className="arena-canvas arena-note" role="status">
          Loading your challenges…
        </p>
      ) : items.length === 0 && !list.open.posted.length ? (
        <>
          <p className="arena-canvas arena-note">No challenges yet. Call someone out.</p>
          <div className="arena-actions">
            <Link className="arena-cta" to={arenaPath.gladiators()}>
              FIND A GLADIATOR
            </Link>
          </div>
        </>
      ) : list.more ? (
        <button
          type="button"
          className="arena-canvas arena-link"
          disabled={list.loadingMore}
          onClick={list.more}
        >
          {list.loadingMore ? "Loading…" : "Show older challenges"}
        </button>
      ) : null}
    </>
  );
}
