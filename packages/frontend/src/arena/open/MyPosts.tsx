import { Link } from "react-router-dom";
import { arenaPath } from "../arena-path";
import { agreedText } from "../challenges/arena-challenge-text";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import type { BattlesContext } from "./use-my-open";

/** The member's challenges still looking for an opponent, above the ones that found one. */
export function MyPosts({ open }: { readonly open: BattlesContext["open"] }) {
  return (
    <>
      {open.posted.length ? (
        <ul className="arena-rows gladiator-tones">
          {open.posted.map((post) => {
            const link = post.audience === "LINK";
            const says = link
              ? "waiting for your friend"
              : post.takerCount
                ? `${post.takerCount} want your challenge`
                : "waiting for takers";
            const action = post.takerCount ? "Choose" : "Open";
            const who = link ? "A friend" : "Anyone";
            return (
              <li key={post.id}>
                <GladiatorFace athlete={post.challenger} />
                <div className="arena-rows__who">
                  <b>{who}</b>
                  <small>
                    {agreedText(post)} · {says}
                  </small>
                </div>
                <Link
                  className={post.takerCount ? "arena-cta" : "arena-quiet"}
                  aria-label={`${action}: ${who}, ${agreedText(post)}`}
                  to={arenaPath.open(post.id)}
                >
                  {action}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      {open.error ? (
        <div className="arena-canvas arena-note" role="alert">
          <p>{open.error}</p>
          <button type="button" className="arena-link" onClick={open.retry}>
            Try again
          </button>
        </div>
      ) : null}
    </>
  );
}
