import { playFailure, playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState } from "react";
import type { PlayShareTarget } from "@hooma/contracts/events";
import { useHoomaFrontend } from "../context";
import { useEventApi } from "./useEventApi";

/** Share a Play game through a revocable link; the server decides who may share. */
export function EventShareControl({
  eventId,
  canPlaceInCommunity = false,
  canShareToHomeNow = false,
}: {
  readonly eventId: string;
  readonly canPlaceInCommunity?: boolean;
  readonly canShareToHomeNow?: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [link, setLink] = useState("");

  useEffect(() => {
    let current = true;
    setActive(false);
    setMessage("");
    setError("");
    setLink("");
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
      setLink(url);
    } catch (reason) {
      setError(playFailure(reason, "shareCreateError", protectedError));
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "HOOMA game", url });
        setMessage(playText("gameShared"));
        return;
      } catch (reason) {
        // A dismissed share sheet ends the action; copying only applies when sharing is unavailable.
        if (reason instanceof DOMException && reason.name === "AbortError") return;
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

  return (
    <div className="play-share">
      {canShareToHomeNow ? <HomeNowShare eventId={eventId} key={eventId} /> : null}
      {canPlaceInCommunity ? <CommunityShare eventId={eventId} /> : null}
      <button type="button" onClick={() => void share()}>
        {active ? t("shareNew") : t("shareGame")}
      </button>
      {active ? (
        <button type="button" onClick={() => void stop()}>
          {t("shareStop")}
        </button>
      ) : null}
      {link ? (
        <input
          className="play-share__link"
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={t("shareGame")}
        />
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}

function HomeNowShare({ eventId }: { readonly eventId: string }) {
  const { t } = useHoomaTranslation("play");
  const api = useEventApi();
  const [state, setState] = useState<{ shared: boolean; eligible: boolean }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void api
      .homeNowShareStatus(eventId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setState(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [api, eventId]);

  if (!state) return error ? <p role="status">{t("homeNowShareError")}</p> : null;
  if (!state.eligible) return null;
  const shared = state.shared;
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          if (pending) return;
          setPending(true);
          setError(false);
          try {
            await api.setHomeNowShare(eventId, !shared);
            setState({ eligible: true, shared: !shared });
            setChanged(true);
          } catch {
            setError(true);
          } finally {
            setPending(false);
          }
        }}
      >
        {t(shared ? "homeNowUnshare" : "homeNowShare")}
      </button>
      {error ? (
        <p role="status">{t("homeNowShareError")}</p>
      ) : changed ? (
        <p role="status">{t(shared ? "homeNowShared" : "homeNowUnshared")}</p>
      ) : null}
    </>
  );
}

/** Places the game in one HOOMA or Athletes community the user belongs to; the server enforces eligibility. */
function CommunityShare({ eventId }: { readonly eventId: string }) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [targets, setTargets] = useState<PlayShareTarget[] | null>(null);
  const [choice, setChoice] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setChoice("");
    setMessage("");
    setError("");
  }, [eventId]);

  useEffect(() => {
    const controller = new AbortController();
    void eventApi.playShareTargets(controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setTargets(items);
      },
      (reason) => {
        if (controller.signal.aborted) return;
        setTargets([]);
        setError(playFailure(reason, "communityShareLoadError", protectedError));
      },
    );
    return () => controller.abort();
  }, [eventApi, protectedError]);

  if (targets === null) return null;
  if (!targets.length) return error ? <p className="error">{error}</p> : null;

  async function place() {
    const target = targets?.find((item) => `${item.kind}:${item.id}` === choice);
    if (!target || pending) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      await eventApi.placeCommunityShare(eventId, { kind: target.kind, targetId: target.id });
      setMessage(playText("communityShareDone", { name: target.name }));
    } catch (reason) {
      setError(playFailure(reason, "communityShareError", protectedError));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="play-share__community">
      <label>
        {t("communityShareTitle")}
        <select value={choice} onChange={(event) => setChoice(event.target.value)}>
          <option value="">{t("communityShareChoose")}</option>
          {targets.map((target) => (
            <option key={`${target.kind}:${target.id}`} value={`${target.kind}:${target.id}`}>
              {t(target.kind === "ATHLETES" ? "playShareAthletes" : "playShareHooma")} ·{" "}
              {target.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" disabled={!choice || pending} onClick={() => void place()}>
        {t("communityShareAction")}
      </button>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
