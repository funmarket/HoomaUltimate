import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRefereeInviteApi } from "./referee-invite-api";

/** Kept for this tab so sign-up and sign-in can return here without the token in any server URL. */
const STORAGE_KEY = "hooma.refereeInvite";

type View =
  | { kind: "LOADING" }
  | { kind: "SIGNED_OUT"; handle: string }
  | { kind: "WRONG_ACCOUNT"; message: string }
  | { kind: "ENDED" }
  | { kind: "INELIGIBLE" }
  | { kind: "FAILED" };

/** Shows no match details: the Referee Board does that once the appointment exists. */
export function RefereeInvitePage({
  accountCard,
}: {
  /** The create-account card for a signed-out recipient; call `done` once signed in. */
  readonly accountCard?: ((handle: string, done: () => void) => ReactNode) | undefined;
}) {
  const { transport, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createRefereeInviteApi(transport), [transport]);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [view, setView] = useState<View>({ kind: "LOADING" });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const token = hash.slice(1) || sessionStorage.getItem(STORAGE_KEY) || "";
    if (!token) {
      setView({ kind: "ENDED" });
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, token);
    let current = true;
    setView({ kind: "LOADING" });
    void (async () => {
      try {
        // Claiming is idempotent and only succeeds for the exact handle; acceptance stays explicit on the Board.
        await api.claim(token);
        if (current) navigate("/profile", { replace: true });
      } catch (reason) {
        if (!current) return;
        const failure = reason instanceof HoomaApiError ? reason : null;
        if (failure?.status === 401) {
          const preview = await api.preview(token).catch(() => null);
          if (!current) return;
          if (!preview) setView({ kind: "FAILED" });
          else if (preview.status === "UNAVAILABLE") setView({ kind: "ENDED" });
          else setView({ kind: "SIGNED_OUT", handle: preview.handle });
        } else if (failure?.code === "OFFICIATING_INVITE_WRONG_ACCOUNT") {
          setView({ kind: "WRONG_ACCOUNT", message: failure.message });
        } else if (failure?.code === "OFFICIATING_OFFICIAL_NOT_ELIGIBLE") {
          setView({ kind: "INELIGIBLE" });
        } else if (failure?.code === "OFFICIATING_INVITE_UNAVAILABLE") {
          setView({ kind: "ENDED" });
        } else {
          setView({ kind: "FAILED" });
        }
      }
    })();
    return () => {
      current = false;
    };
  }, [api, hash, navigate, retry]);

  const account = view.kind === "SIGNED_OUT" ? authenticationHref("/referee-invite") : null;

  return (
    <div className="hooma-lane--content">
      <section className="panel">
        <h1>Referee invitation</h1>
        {view.kind === "LOADING" ? <p role="status">Checking your invitation…</p> : null}
        {view.kind === "SIGNED_OUT" ? (
          <>
            <p>
              You’re invited to referee. This invitation is for <strong>@{view.handle}</strong>.
            </p>
            {accountCard ? (
              accountCard(view.handle, () => window.location.assign("/referee-invite"))
            ) : account ? (
              <a className="hooma-outline-control hooma-action" href={account}>
                Create account
              </a>
            ) : null}
          </>
        ) : null}
        {view.kind === "WRONG_ACCOUNT" ? (
          <p>{view.message}. Sign in with that account, then open the link again.</p>
        ) : null}
        {view.kind === "ENDED" ? <p>This referee invitation has ended.</p> : null}
        {view.kind === "INELIGIBLE" ? <p>This account can’t referee.</p> : null}
        {view.kind === "FAILED" ? (
          <>
            <p className="error">The invitation couldn’t be checked.</p>
            <button type="button" onClick={() => setRetry((value) => value + 1)}>
              Try again
            </button>
          </>
        ) : null}
      </section>
    </div>
  );
}
