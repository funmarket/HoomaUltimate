import { playFailure, playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState, type FormEvent } from "react";
import { playShareGroupSchema, type PlayShareGroup } from "@hooma/contracts/events";
import { PlayShareWithField } from "./PlayShareWithField";
import { HoomaApiError } from "../http";
import { useHoomaFrontend } from "../context";
import { useEventApi } from "./useEventApi";

/** Link sharing and the organizer’s single community placement are separate actions. */
export function EventShareControl({
  eventId,
  canShareToCommunity,
}: {
  readonly eventId: string;
  readonly canShareToCommunity: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [communityOpen, setCommunityOpen] = useState(false);
  const [kind, setKind] = useState<PlayShareGroup["kind"] | "EVERYONE">("EVERYONE");
  const [savingPlacement, setSavingPlacement] = useState(false);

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
      setError(playFailure(reason, "shareCreateError", protectedError));
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOOMA game", url });
        setMessage(playText("gameShared"));
        return;
      } catch {
        // Fall through to copying when the share sheet is dismissed or unavailable.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage(playText("linkCopied"));
    } catch {
      setError(playText("shareCopyError"));
    }
  }

  async function stop() {
    setMessage("");
    setError("");
    try {
      await eventApi.revokeShare(eventId);
      setActive(false);
      setMessage(playText("shareStopped"));
    } catch (reason) {
      setError(playFailure(reason, "shareStopError", protectedError));
    }
  }

  async function placeCommunityShare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canShareToCommunity || savingPlacement) return;
    setMessage("");
    setError("");
    const form = new FormData(event.currentTarget);
    const destination = playShareGroupSchema.safeParse({
      kind,
      targetId: form.get("shareTargetId"),
    });
    if (!destination.success) {
      setError(t("playShareChooseTarget"));
      return;
    }
    setSavingPlacement(true);
    try {
      await eventApi.placePlayCommunityShare(eventId, destination.data);
      setCommunityOpen(false);
      setKind("EVERYONE");
      setMessage(t("playShareCommunityDone"));
    } catch (reason) {
      setError(
        reason instanceof HoomaApiError && reason.code === "PLAY_SHARE_ALREADY_PLACED"
          ? t("playShareCommunityAlreadyPlaced")
          : playFailure(reason, "playShareCommunityFailed", protectedError),
      );
    } finally {
      setSavingPlacement(false);
    }
  }

  const linkActions = (
    <div className="play-share__actions">
      <button className="hooma-touch-action" type="button" onClick={() => void share()}>
        {active ? t("shareNew") : t(canShareToCommunity ? "playShareLinkAction" : "shareGame")}
      </button>
      {active ? (
        <button className="hooma-touch-action" type="button" onClick={() => void stop()}>
          {t("shareStop")}
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="play-share">
      {canShareToCommunity ? (
        <details>
          <summary>{t("shareGame")}</summary>
          {linkActions}
          {communityOpen ? (
            <form className="play-share__community" onSubmit={placeCommunityShare}>
              <fieldset disabled={savingPlacement}>
                <PlayShareWithField kind={kind} onKindChange={setKind} enabled communityOnly />
                <div className="play-share__actions">
                  <button
                    type="submit"
                    className="hooma-touch-action hooma-touch-action--primary"
                    disabled={kind === "EVERYONE"}
                  >
                    {savingPlacement ? t("saving") : t("playShareToCommunity")}
                  </button>
                  <button
                    type="button"
                    className="hooma-touch-action"
                    onClick={() => {
                      setCommunityOpen(false);
                      setKind("EVERYONE");
                      setError("");
                    }}
                  >
                    {t("cancel")}
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <button
              type="button"
              className="hooma-touch-action"
              onClick={() => {
                setError("");
                setMessage("");
                setCommunityOpen(true);
              }}
            >
              {t("playShareToCommunity")}
            </button>
          )}
        </details>
      ) : (
        linkActions
      )}
      {message ? <p role="status">{message}</p> : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
