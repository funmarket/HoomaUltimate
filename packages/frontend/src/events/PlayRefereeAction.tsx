import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useHoomaTranslation } from "@hooma/ui";
import { AccountMenuWhistleIcon } from "@hooma/ui/shell";
import { useHoomaFrontend } from "../context";
import { createProfileApi } from "../profile-api";
import { playText } from "./play-copy";

const INTENT = "referee";
const RETURN = "/play?action=referee";
const KEY = "hooma.play.referee-intent";
const DESK = "/referee/center/desk";

function rememberIntent() {
  try {
    window.sessionStorage.setItem(KEY, INTENT);
  } catch {
    // Sign-in still works in a host that blocks session storage.
  }
}

function takeIntent() {
  try {
    const value = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    return value === INTENT;
  } catch {
    return false;
  }
}

export function PlayRefereeAction({
  userId,
  loading,
}: {
  readonly userId: string | null;
  readonly loading: boolean;
}) {
  const { t } = useHoomaTranslation("play");
  const { transport, authenticationHref, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createProfileApi(transport), [transport]);
  const navigate = useNavigate();
  const [query, setQuery] = useSearchParams();
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    setBusy(false);
    setError("");
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, [api, userId]);

  const open = useCallback(async () => {
    if (!userId || current.current) return;
    const attempt = new AbortController();
    current.current = attempt;
    const { signal } = attempt;
    setBusy(true);
    setError("");
    try {
      let profile = await api.mine(signal);
      if (signal.aborted || profile.id !== userId) return;
      if (!profile.identities.includes("REFEREE")) profile = await api.enableReferee(signal);
      if (signal.aborted || profile.id !== userId) return;
      if (!profile.identities.includes("REFEREE")) {
        setError(playText("refereeActivationFailed"));
        return;
      }
      navigate(DESK);
    } catch (reason) {
      if (!signal.aborted) {
        const fallback = playText("refereeActivationFailed");
        protectedError(reason, fallback);
        setError(fallback);
      }
    } finally {
      if (current.current === attempt) {
        current.current = null;
        setBusy(false);
      }
    }
  }, [api, navigate, protectedError, userId]);

  useEffect(() => {
    if (loading || !userId || query.get("action") !== INTENT) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const requestedHere = takeIntent();
      const next = new URLSearchParams(query);
      next.delete("action");
      setQuery(next, { replace: true });
      if (requestedHere) void open();
    });
    return () => {
      active = false;
    };
  }, [loading, userId, query, setQuery, open]);

  const href = !loading && !userId ? authenticationHref(RETURN) : null;
  const content = (
    <>
      <span className="play-quick-action__plus" aria-hidden="true">
        +
      </span>
      <span>{t("referee")}</span>
      <AccountMenuWhistleIcon />
    </>
  );
  return (
    <>
      {href ? (
        <a className="play-quick-action" href={href} onClick={rememberIntent}>
          {content}
        </a>
      ) : (
        <button
          className="play-quick-action"
          type="button"
          disabled={loading || !userId || busy}
          aria-busy={busy}
          onClick={() => void open()}
        >
          {content}
        </button>
      )}
      {busy ? (
        <span className="visually-hidden" role="status">
          {t("openingRefereeCenter")}
        </span>
      ) : null}
      {error ? (
        <p className="error play-quick-actions__error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
