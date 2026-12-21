import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRefereeInviteApi } from "../officiating/referee-invite-api";

/** The existing create-account card; `done` runs once the new account is signed in. */
export type RefereeSignupCard = (handle: string, done: () => void) => ReactNode;

/**
 * The organizer's actions for a referee handle nobody has yet: sign that person up here, or copy a link for their
 * own phone. Renders nothing when there is no open invite.
 */
export function RefereeInviteCopy({
  eventId,
  signupCard,
}: {
  readonly eventId: string;
  readonly signupCard?: RefereeSignupCard | undefined;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRefereeInviteApi(transport), [transport]);
  const location = useLocation();
  const navigate = useNavigate();
  const justPublished = Boolean(
    (location.state as { refereeSignup?: boolean } | null)?.refereeSignup,
  );
  const [invite, setInvite] = useState<{ handle: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  // The claim token is issued while the organizer is still signed in; signing up replaces the session.
  const [signupToken, setSignupToken] = useState("");
  const sheet = useRef<HTMLDialogElement>(null);
  const opened = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setInvite(null);
    setFailed(false);
    setMessage("");
    setManual("");
    setSignupToken("");
    void api.status(eventId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setInvite(result.invite);
      },
      (reason) => {
        // Not being the organizer is not a failure to report.
        if (
          !controller.signal.aborted &&
          !(reason instanceof HoomaApiError && reason.status === 403)
        )
          setFailed(true);
      },
    );
    return () => controller.abort();
  }, [api, eventId, retry]);

  async function linkUrl() {
    return new URL((await api.issueLink(eventId)).path, window.location.origin);
  }

  async function signUp() {
    setMessage("");
    try {
      setSignupToken((await linkUrl()).hash.slice(1));
    } catch {
      setMessage("Sign-up is unavailable right now.");
    }
  }

  // Straight after publishing, the sign-up opens by itself.
  useEffect(() => {
    if (!invite || !signupCard || !justPublished || opened.current) return;
    opened.current = true;
    void signUp();
    // Once only: history keeps this state across a reload, which must not reopen the sheet.
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: { ...(location.state as object), refereeSignup: false } },
    );
  }, [invite, signupCard, justPublished]);

  useEffect(() => {
    if (signupToken) sheet.current?.showModal?.();
  }, [signupToken]);

  async function finish() {
    try {
      await api.claim(signupToken);
    } catch {
      setMessage("The account was created, but the referee invite could not be added.");
      return;
    }
    // A full load picks up the new session.
    window.location.assign("/profile");
  }

  async function copy() {
    setMessage("");
    setManual("");
    let url: string;
    try {
      url = (await linkUrl()).toString();
    } catch {
      setMessage("The invite link is unavailable right now.");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Invite link copied.");
    } catch {
      setManual(url);
    }
  }

  if (failed)
    return (
      <div className="play-share">
        <p className="error">The game is published, but the referee invite is unavailable.</p>
        <button type="button" onClick={() => setRetry((value) => value + 1)}>
          Try again
        </button>
      </div>
    );
  if (!invite) return null;
  return (
    <div className="play-share">
      <p>Referee @{invite.handle} isn’t on HOOMA yet.</p>
      {signupCard ? (
        <button type="button" onClick={() => void signUp()}>
          Sign them up
        </button>
      ) : null}
      <button type="button" onClick={() => void copy()}>
        Copy referee invite link
      </button>
      {manual ? (
        <input
          className="play-share__link"
          readOnly
          value={manual}
          onFocus={(event) => event.currentTarget.select()}
          aria-label="Referee invite link"
        />
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {signupCard && signupToken ? (
        <dialog
          ref={sheet}
          className="play-referee-signup"
          aria-label={`Sign up @${invite.handle}`}
          onClose={() => setSignupToken("")}
        >
          <h2>Sign up @{invite.handle}</h2>
          <p>Creating the account signs you out on this phone.</p>
          {signupCard(invite.handle, () => void finish())}
          {message ? <p className="error">{message}</p> : null}
          <button type="button" onClick={() => setSignupToken("")}>
            Close
          </button>
        </dialog>
      ) : null}
    </div>
  );
}
