import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Mail, Zap } from "lucide-react";
import type { ArenaPassport } from "@hooma/contracts/arena-passport";
import { useHoomaFrontend } from "../../context";
import { HoomaApiError } from "../../http";
import { arenaPath } from "../arena-path";
import { athleteName } from "../athlete-name";
import { useAthleteActions, type ArenaVisit, type AthleteAction } from "../use-athlete-actions";
import { useArenaEnrollment } from "../use-arena-enrollment";
import { createArenaPassportApi } from "./arena-passport-api";
import { PassportFrame, PassportMessage } from "./PassportFrame";
import { PassportParts } from "./PassportParts";

/** Another athlete's Passport, with the way to write to them and to challenge them. */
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
    known: passport && [passport],
    mySports: mine.enrollment?.sports ?? (mine.error ? [] : null),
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
            ? "This athlete is not in Arena, or keeps their Passport to themselves."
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

  const { challenge, whistle } = actionsFor(passport);
  return (
    <>
      {layer}
      <PassportFrame
        passport={passport}
        share
        foot={
          challenge || whistle ? (
            <>
              {whistle ? (
                <Action {...whistle} label="Contact athlete" lead to={athleteName(passport)}>
                  <Mail aria-hidden="true" size={22} />
                </Action>
              ) : null}
              {challenge ? (
                <Action {...challenge} to={athleteName(passport)}>
                  <Zap aria-hidden="true" size={22} fill="currentColor" />
                </Action>
              ) : null}
            </>
          ) : null
        }
      >
        <PassportParts passport={passport} />
      </PassportFrame>
    </>
  );
}

function Action({
  label,
  href,
  act,
  lead = false,
  to,
  children,
}: AthleteAction & {
  readonly lead?: boolean;
  readonly to: string;
  readonly children: ReactNode;
}) {
  const shared = {
    className: `passport-action${lead ? " passport-action--lead" : ""}`,
    "aria-label": `${label}: ${to}`,
  };
  return href ? (
    <a {...shared} href={href}>
      {children} {label}
    </a>
  ) : (
    <button {...shared} type="button" onClick={act}>
      {children} {label}
    </button>
  );
}
