import { useEffect } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { ArenaOpenChallengeView } from "@hooma/contracts/arena-open";
import { useHoomaFrontend } from "../../context";
import { useArena } from "../arena-context";
import { arenaPath } from "../arena-path";
import { ArenaSheet } from "../ArenaSheet";
import { athleteName, shortName } from "../athlete-name";
import { arenaSport } from "../arena-sport";
import { Facts } from "../challenges/stage-parts";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { openMessage, takenText } from "./open-text";
import { OpenPoster } from "./OpenPoster";
import { TakeAnswer } from "./TakeAnswer";
import { useOpenChallenge } from "./use-open-challenge";
import { useTake } from "./use-take";

/** What a post and a friend link lead to. */
export function OpenChallengePage() {
  const { openId = "" } = useParams();
  const { me } = useArena();
  return <Opened key={openId} id={openId} signedIn={me !== null} />;
}

function Opened({ id, signedIn }: { readonly id: string; readonly signedIn: boolean }) {
  const navigate = useNavigate();
  const { post, missing, keep } = useOpenChallenge(id, signedIn);
  const close = () => void navigate(arenaPath.challenges(), { replace: true });
  if (missing)
    return (
      <p className="arena-canvas arena-note" role="status">
        That challenge is not here any more.
      </p>
    );
  return post ? <Sheet post={post} keep={keep} onClose={close} /> : null;
}

function Sheet({
  post,
  keep,
  onClose,
}: {
  readonly post: ArenaOpenChallengeView;
  readonly keep: (post: ArenaOpenChallengeView) => void;
  readonly onClose: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { me, share } = useArena();
  const { authenticationHref } = useHoomaFrontend();
  const take = useTake(post);
  const name = shortName(post.challenger);
  const address = arenaPath.open(post.id);
  const owner = post.role === "OWNER";
  const link = post.audience === "LINK";
  const sharing = () =>
    ({
      message: openMessage(post),
      path: address,
      card: <OpenPoster post={post} />,
    }) as const;
  const fight = (challengeId: string) => void navigate(arenaPath.challenges(challengeId));

  // Just posted: the next thing to do is to send it on.
  const posted = (location.state as { share?: boolean } | null)?.share === true;
  useEffect(() => {
    if (!posted) return;
    void navigate(address, { replace: true, state: null });
    share({
      ...sharing(),
      ...(link
        ? {
            heading: "Your link is ready",
            note: "The first person to accept it is your opponent. It works for 7 days.",
          }
        : { heading: "It's on the fight card", note: "Share it so more people take it." }),
    });
  }, [posted]);

  return (
    <ArenaSheet
      title={owner ? "Your open challenge" : link ? `${name} challenged you` : `${name} is open`}
      onClose={onClose}
    >
      <OpenPoster post={post} />
      <Facts challenge={{ ...post, settle: null }} />
      {!post.open ? (
        <>
          <p className="arena-note" role="status">
            This challenge is no longer open.
          </p>
          {post.challengeId ? (
            <div className="arena-actions">
              <Link className="arena-cta" to={arenaPath.challenges(post.challengeId)}>
                OPEN IT
              </Link>
            </div>
          ) : null}
        </>
      ) : owner ? (
        <>
          {link ? null : (
            <>
              <p className="arena-note">
                {post.takers.length
                  ? `${post.takers.length} want this. Choose one.`
                  : "Nobody has taken it yet."}
              </p>
              <ul className="arena-rows gladiator-tones">
                {post.takers.map((athlete) => (
                  <li key={athlete.username}>
                    <GladiatorFace athlete={athlete} />
                    <div className="arena-rows__who">
                      <b dir="auto">{athleteName(athlete)}</b>
                      <small>
                        {athlete.sports.map(arenaSport).join(", ")} · {athlete.wins}-
                        {athlete.losses}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="arena-cta"
                      aria-label={`Fight ${athleteName(athlete)}`}
                      disabled={take.busy}
                      onClick={() =>
                        void take.answer(async () => {
                          fight((await take.api.choose(post.id, athlete.username)).id);
                        })
                      }
                    >
                      Fight
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="arena-actions">
            <button type="button" className="arena-quiet" onClick={() => share(sharing())}>
              Share
            </button>
            <button
              type="button"
              className="arena-quiet"
              disabled={take.busy}
              onClick={() =>
                void take.answer(async () => {
                  await take.api.takeDown(post.id);
                  onClose();
                })
              }
            >
              Take it down
            </button>
          </div>
        </>
      ) : post.role === "TAKER" ? (
        <p className="arena-note" role="status">
          {takenText(name)}
        </p>
      ) : (
        <>
          <div className="arena-actions">
            {me ? (
              <button
                type="button"
                className="arena-cta"
                disabled={take.busy}
                onClick={() =>
                  void take.answer(async () => {
                    if (link) fight((await take.api.accept(post.id, "PUBLIC")).id);
                    else keep(await take.api.take(post.id));
                  })
                }
              >
                {link ? "ACCEPT" : "I'M IN"}
              </button>
            ) : (
              <a className="arena-cta" href={authenticationHref(address) ?? undefined}>
                {link ? "ACCEPT" : "I'M IN"}
              </a>
            )}
          </div>
          {!me && link ? (
            <p className="arena-note">
              New here? You make your account, then come straight back to this challenge and accept
              it.
            </p>
          ) : null}
          <button type="button" className="arena-link" onClick={onClose}>
            Not now
          </button>
          {me && !link ? (
            <button
              type="button"
              className="arena-link"
              onClick={() => void take.answer(async () => void (await take.api.report(post.id)))}
            >
              Report
            </button>
          ) : null}
        </>
      )}
      <TakeAnswer take={take} />
    </ArenaSheet>
  );
}
