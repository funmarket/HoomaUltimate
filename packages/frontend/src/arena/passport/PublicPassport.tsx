import { useEffect, useMemo, useState } from "react";
import type { ArenaPassport } from "@hooma/contracts/arena-passport";
import { AccountMenuWhistleIcon } from "@hooma/ui/shell";
import { useHoomaFrontend } from "../../context";
import { HoomaApiError } from "../../http";
import { arenaPath } from "../arena-path";
import { athleteName } from "../athlete-name";
import { useAthleteActions, type ArenaVisit, type AthleteAction } from "../use-athlete-actions";
import { useArenaEnrollment } from "../use-arena-enrollment";
import { createArenaPassportApi } from "./arena-passport-api";
import { PassportFrame, PassportMessage } from "./PassportFrame";
import { PassportGladiatorCard } from "./PassportGladiatorCard";
import { PassportParts } from "./PassportParts";

/** Another athlete's Passport, with the way to write to them and to their Gladiator card. */
export function PublicPassport({ username, ...visit }: ArenaVisit & { readonly username: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaPassportApi(transport), [transport]);
  const [passport, setPassport] = useState<ArenaPassport | null>(null);
  const [error, setError] = useState<{ readonly text: string; readonly gone: boolean } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);
  const mine = useArenaEnrollment(visit.me?.id ?? null);
  const { actionsFor, layer } = useAthleteActions({
    ...visit,
    address: arenaPath.athlete(username),
    known: passport && [passport.card ?? passport],
    mySports: mine.enrollment?.sports ?? (mine.error ? [] : null),
    whistleTone: "passport",
  });

  useEffect(() => {
    const abort = new AbortController();
    setError(null);
    void api.of(username, abort.signal).then(
      (found) => {
        if (!abort.signal.aborted) setPassport(found);
      },
      (reason) => {
        if (abort.signal.aborted) return;
        const gone = reason instanceof HoomaApiError && reason.status === 404;
        setError({
          text: gone
            ? "This athlete has no published Passport."
            : protectedError(reason, "Unable to load this Passport"),
          gone,
        });
      },
    );
    return () => abort.abort();
  }, [api, attempt, protectedError, username]);

  if (!passport)
    return error ? (
      <PassportMessage
        title={error.gone ? "Athlete not found" : "Something went wrong"}
        text={error.text}
        {...(error.gone
          ? {}
          : { action: { label: "Try again", act: () => setAttempt((value) => value + 1) } })}
      />
    ) : (
      <PassportMessage loading />
    );

  // Challenges go by what the athlete plays in Arena, which is what their card holds.
  const actions = actionsFor(passport.card ?? passport);
  const name = athleteName(passport);
  return (
    <>
      {layer}
      <PassportFrame
        passport={passport}
        share
        foot={
          <>
            {actions.whistle ? <WhistleButton {...actions.whistle} to={name} /> : null}
            {passport.card ? (
              <PassportGladiatorCard athlete={passport.card} actions={actions} />
            ) : null}
          </>
        }
      >
        <PassportParts passport={passport} />
      </PassportFrame>
    </>
  );
}

function WhistleButton({ label, href, act, to }: AthleteAction & { readonly to: string }) {
  const shared = {
    className: "passport-action passport-action--quiet",
    "aria-label": `${label}: ${to}`,
  };
  const face = (
    <>
      {label}
      <span className="passport-action__signal" aria-hidden="true">
        <AccountMenuWhistleIcon />
      </span>
    </>
  );
  return href ? (
    <a {...shared} href={href}>
      {face}
    </a>
  ) : (
    <button {...shared} type="button" onClick={act}>
      {face}
    </button>
  );
}
