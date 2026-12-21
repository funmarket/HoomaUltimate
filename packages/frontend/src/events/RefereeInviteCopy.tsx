import { useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRefereeInviteApi } from "../officiating/referee-invite-api";

/**
 * The organizer shares (or copies) a link for a referee handle nobody has yet; HOOMA sends nothing. Renders
 * nothing when there is no open invite.
 */
export function RefereeInviteCopy({ eventId }: { readonly eventId: string }) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createRefereeInviteApi(transport), [transport]);
  const [invite, setInvite] = useState<{ handle: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setInvite(null);
    setFailed(false);
    setMessage("");
    setManual("");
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

  async function share() {
    setMessage("");
    setManual("");
    let url: string;
    try {
      url = new URL((await api.issueLink(eventId)).path, window.location.origin).toString();
    } catch {
      setMessage("The invite link is unavailable right now.");
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOOMA referee invite", url });
        setMessage("Invite shared.");
        return;
      } catch (reason) {
        // A dismissed share sheet ends the action; copying only applies when sharing is unavailable.
        if (reason instanceof DOMException && reason.name === "AbortError") return;
      }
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
      <button type="button" onClick={() => void share()}>
        {"share" in navigator ? "Share referee invite" : "Copy referee invite link"}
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
    </div>
  );
}
