import { useEffect, useState } from "react";
import { useHoomaFrontend } from "../context";
import { useEventApi } from "./useEventApi";

/** Share a Play game through a revocable link; the server decides who may share. */
export function EventShareControl({ eventId }: { readonly eventId: string }) {
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setActive(false);
    void eventApi
      .shareStatus(eventId)
      .then((status) => current && setActive(status.active))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [eventApi, eventId]);

  async function share() {
    setMessage("");
    setError("");
    let url: string;
    try {
      const created = await eventApi.createShare(eventId);
      url = new URL(created.path, window.location.origin).toString();
      setActive(true);
    } catch (reason) {
      setError(protectedError(reason, "Unable to create a share link"));
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOOMA game", url });
        setMessage("Game shared.");
        return;
      } catch {
        // Fall through to copying when the share sheet is dismissed or unavailable.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Share link copied.");
    } catch {
      setError("Unable to share or copy the link on this device.");
    }
  }

  async function stop() {
    setMessage("");
    setError("");
    try {
      await eventApi.revokeShare(eventId);
      setActive(false);
      setMessage("Sharing stopped. The old link no longer works.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to stop sharing"));
    }
  }

  return (
    <div className="play-share">
      <button type="button" onClick={() => void share()}>
        {active ? "Share a new link" : "Share game"}
      </button>
      {active ? (
        <button type="button" onClick={() => void stop()}>
          Stop sharing
        </button>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
