import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { useArena } from "../arena-context";
import { createArenaOpenApi } from "../arena-open-api";
import { arenaPath } from "../arena-path";
import { shortName } from "../athlete-name";
import { agreedText } from "../challenges/arena-challenge-text";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import { openMessage, openNote, takenText } from "./open-text";
import { OpenPoster } from "./OpenPoster";
import { TakeAnswer } from "./TakeAnswer";
import { useTake } from "./use-take";

/** The posts anyone may take, on the fight card. */
export function OpenChallenges({ takenIds }: { readonly takenIds: readonly string[] }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaOpenApi(transport), [transport]);
  const list = usePublicList<ArenaOpenChallenge>(
    useCallback(
      (cursor: string | undefined, signal: AbortSignal) => api.list(cursor, signal),
      [api],
    ),
  );
  const shown = list.items ?? [];
  return (
    <section aria-label="Open challenges">
      <header className="arena-head arena-canvas">
        <h2>Open challenges</h2>
      </header>
      {shown.map((post) => (
        <Post key={post.id} post={post} taken={takenIds.includes(post.id)} />
      ))}
      <PublicListFoot
        list={list}
        what="open challenges"
        empty={shown.length ? null : "Nobody is looking for an opponent right now."}
      />
    </section>
  );
}

function Post({ post, taken }: { readonly post: ArenaOpenChallenge; readonly taken: boolean }) {
  const { me, share } = useArena();
  const { authenticationHref } = useHoomaFrontend();
  const take = useTake(post);
  const [mine, setMine] = useState(false);
  const name = shortName(post.challenger);
  const own = post.challenger.username === me?.presentation.username;
  const address = arenaPath.open(post.id);
  const said = `${name}, ${agreedText(post)}`;
  return (
    <article aria-label={`${name} is looking for an opponent`}>
      <OpenPoster post={post} />
      <p className="arena-canvas arena-note">{openNote(post)}</p>
      {taken || mine ? (
        <p className="arena-canvas arena-note" role="status">
          {takenText(name)}
        </p>
      ) : null}
      <div className="arena-actions">
        {own ? (
          <Link className="arena-cta" data-tone="blue" to={address}>
            Choose
          </Link>
        ) : taken || mine ? null : me ? (
          <button
            type="button"
            className="arena-cta"
            data-tone="blue"
            disabled={take.busy}
            onClick={() =>
              void take.answer(async () => {
                await take.api.take(post.id);
                setMine(true);
              })
            }
          >
            I'M IN
          </button>
        ) : (
          <a className="arena-cta" data-tone="blue" href={authenticationHref(address) ?? undefined}>
            I'M IN
          </a>
        )}
        <button
          type="button"
          className="arena-quiet"
          aria-label={`Share: ${said}`}
          onClick={() =>
            share({
              message: openMessage(post),
              path: address,
              card: <OpenPoster post={post} />,
            })
          }
        >
          Share
        </button>
      </div>
      <TakeAnswer take={take} />
    </article>
  );
}
