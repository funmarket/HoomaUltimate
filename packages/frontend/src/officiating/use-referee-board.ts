import { useCallback, useEffect, useRef, useState } from "react";
import type { OfficiatingState } from "@hooma/contracts/officiating";
import { HoomaApiError } from "../http";
import { useIdentityScope } from "../identity-scope";
import type { RefereeBoardApi } from "./api";
import { isRecordingOnline, RecordedOfflineError } from "./api";
import { RecordingBlockedError } from "./recording-outbox";

/**
 * How a command ended. `refused` means the server answered and recorded nothing, so the caller may release its
 * command key. `ambiguous` means no answer was received (network loss, timeout): the outcome is unknown, so the caller
 * must keep its command key and retry with it; the server returns the stored event for an identical retry.
 */
export type BoardCommandOutcome =
  "applied" | "queued-offline" | "queued" | "refused" | "ambiguous" | "stale";

/**
 * The Board's server state for one fixture and one viewer scope. Responses are applied only while they still belong
 * to the current fixture and scope, and never replace a newer revision with an older one.
 */
export function useRefereeBoard(api: RefereeBoardApi, tournamentId: string, matchId: string) {
  // The canonical signed-in account (provided by the application shell). A change of account discards the
  // previous account's Board state, even when the fixture is the same.
  const account = useIdentityScope();
  api.setRecordingAccount(account ?? null);
  const contextKey = `${account ?? "none"}|${tournamentId}|${matchId}`;
  const [state, setState] = useState<OfficiatingState | null>(null);
  // Read errors clear on a later successful read. A command's refusal or failure stays visible until the next command,
  // even though the state is re-read after it.
  const [readError, setReadError] = useState("");
  const [commandError, setCommandError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [blockedCode, setBlockedCode] = useState<string | null>(null);
  const [online, setOnline] = useState(isRecordingOnline);
  const [syncing, setSyncing] = useState(false);
  const syncRequest = useRef(0);
  const [busy, setBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);

  // The context the hook currently serves. Late responses from another context are dropped by comparing this.
  const contextRef = useRef(contextKey);
  const stateRef = useRef<OfficiatingState | null>(null);
  const requestId = useRef(0);
  const inFlight = useRef(false);

  // Applies a server state only to the current context and never over a newer revision.
  const apply = useCallback((next: OfficiatingState, forContext: string) => {
    if (contextRef.current !== forContext) return false;
    const current = stateRef.current;
    if (current && current.revision > next.revision) return false;
    stateRef.current = next;
    setState(next);
    return true;
  }, []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const forContext = contextRef.current;
      const id = ++requestId.current;
      try {
        const next = await api.state(tournamentId, matchId, signal);
        if (id !== requestId.current) return;
        if (apply(next, forContext)) setReadError("");
      } catch (cause) {
        if (signal?.aborted || contextRef.current !== forContext) return;
        if (id === requestId.current) setReadError(messageOf(cause));
      }
    },
    [api, tournamentId, matchId, apply],
  );

  const refreshQueuedCount = useCallback(async () => {
    const forContext = contextRef.current;
    const count = await api.pendingRecordingCount(matchId, account ?? undefined);
    if (contextRef.current === forContext) setQueuedCount(count);
  }, [account, api, matchId]);

  const resume = useCallback(
    async (signal?: AbortSignal) => {
      const forContext = contextRef.current;
      const attempt = ++syncRequest.current;
      const isCurrent = () =>
        !signal?.aborted && contextRef.current === forContext && syncRequest.current === attempt;
      const connected = isRecordingOnline();
      setOnline(connected);
      setSyncing(connected);
      try {
        if (!connected) return;
        const flushed = await api.flushRecording(tournamentId, matchId, account ?? undefined);
        if (isCurrent()) {
          if (flushed) apply(flushed, forContext);
          setSyncError("");
          setBlockedCode(null);
        }
      } catch (cause) {
        if (isCurrent()) {
          setSyncError(messageOf(cause));
          if (cause instanceof RecordingBlockedError) setBlockedCode(cause.block.code ?? "REFUSED");
        }
      } finally {
        if (isCurrent()) {
          try {
            await refreshQueuedCount();
            if (connected && isCurrent()) await load(signal);
          } catch (cause) {
            if (isCurrent()) setSyncError(messageOf(cause));
          } finally {
            if (isCurrent()) setSyncing(false);
          }
        }
      }
    },
    [account, api, apply, load, matchId, refreshQueuedCount, tournamentId],
  );

  useEffect(() => {
    // A new fixture or viewer scope never shows the previous state, error or in-flight lock.
    contextRef.current = contextKey;
    stateRef.current = null;
    inFlight.current = false;
    setState(null);
    setReadError("");
    setCommandError("");
    setSyncError("");
    setBlockedCode(null);
    setSyncing(false);
    setBusy(false);
    setQueuedCount(0);
    const controller = new AbortController();
    void resume(controller.signal);
    return () => {
      controller.abort();
      requestId.current++;
    };
  }, [contextKey, resume]);

  useEffect(() => {
    if (
      !account ||
      state?.viewer.role !== "OFFICIAL" ||
      state.fixture.completed ||
      state.phase === "FULL_TIME"
    )
      return;
    let active = true;
    void api.prepareRecording(tournamentId, matchId, account).catch((cause: unknown) => {
      if (active && contextRef.current === contextKey) {
        setSyncError(messageOf(cause));
        if (cause instanceof RecordingBlockedError) setBlockedCode(cause.block.code ?? "REFUSED");
      }
    });
    return () => {
      active = false;
    };
  }, [
    account,
    api,
    contextKey,
    matchId,
    state?.fixture.completed,
    state?.phase,
    state?.viewer.role,
    tournamentId,
  ]);

  // Resume and reconnection re-read the persisted state once. A successful read clears an earlier connection error.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void resume();
    };
    const onOnline = () => void resume();
    const onOffline = () => setOnline(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [resume]);

  const watching =
    state?.enabled &&
    !state.fixture.completed &&
    !state.abandoned &&
    Boolean(
      state.phase !== "FULL_TIME" ||
      state.knockoutDecisionDeadlineAt ||
      state.penaltySeries?.nextSide ||
      state.reviewDeadlineAt ||
      !state.timedOutAt,
    );
  useEffect(() => {
    if (!watching) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(async () => {
        if (document.visibilityState !== "hidden" && !inFlight.current)
          await load(controller.signal);
        if (!controller.signal.aborted) schedule();
      }, 15_000);
    };
    schedule();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [load, watching, contextKey]);

  /** Runs one command at a time against the state it was based on. */
  const act = useCallback(
    async (
      command: (current: OfficiatingState) => Promise<OfficiatingState>,
    ): Promise<BoardCommandOutcome> => {
      const current = stateRef.current;
      if (!current || inFlight.current) return "stale";
      const forContext = contextRef.current;
      inFlight.current = true;
      setBusy(true);
      setCommandError("");
      try {
        const next = await command(current);
        if (contextRef.current !== forContext) return "stale";
        apply(next, forContext);
        setSyncError("");
        await refreshQueuedCount();
        return "applied";
      } catch (cause) {
        if (contextRef.current !== forContext) return "stale";
        if (cause instanceof RecordingBlockedError) {
          setBlockedCode(cause.block.code ?? "REFUSED");
          setSyncError(cause.message);
          await refreshQueuedCount();
          return "queued";
        }
        if (cause instanceof RecordedOfflineError) {
          setSyncError(cause.message);
          await refreshQueuedCount();
          return cause.localOnly ? "queued-offline" : "queued";
        }
        const refused = cause instanceof HoomaApiError;
        setCommandError(messageOf(cause));
        // Re-read the persisted state so the screen shows what the server actually holds.
        await load();
        return refused ? "refused" : "ambiguous";
      } finally {
        if (contextRef.current === forContext) {
          inFlight.current = false;
          setBusy(false);
        }
      }
    },
    [apply, load, refreshQueuedCount],
  );

  // Rendering can happen before the scope-reset effect. Never expose the prior
  // account's recording metadata during that render.
  const currentScope = contextRef.current === contextKey;
  return {
    state: currentScope ? state : null,
    error: currentScope ? syncError || commandError || readError : "",
    syncError: currentScope ? syncError : "",
    syncBlocked: currentScope && blockedCode !== null,
    syncStale:
      currentScope &&
      (blockedCode === "OFFICIATING_REVISION_CONFLICT" ||
        blockedCode === "OFFICIATING_DEVICE_CONFLICT"),
    online,
    syncing: currentScope && syncing,
    busy: currentScope && busy,
    queuedCount: currentScope ? queuedCount : 0,
    act,
    reload: () => resume(),
    /** True when a refused Kick off was discarded and the board is unblocked. */
    discardRefusedKickoff: async (): Promise<boolean> => {
      if (busy || !account) return false;
      const discarded = await api.discardRefusedKickoff(matchId, account);
      if (discarded) {
        setBlockedCode(null);
        setSyncError("");
        setCommandError("");
        await refreshQueuedCount();
        await resume();
      }
      return discarded;
    },
    closeRecording: async () => {
      if (busy || syncing || !online || !account) return;
      setBusy(true);
      setCommandError("");
      try {
        await api.closeRecording(tournamentId, matchId);
        await refreshQueuedCount();
        setSyncError("");
        await load();
      } catch (cause) {
        setSyncError(messageOf(cause));
        if (cause instanceof RecordingBlockedError) setBlockedCode(cause.block.code ?? "REFUSED");
        await load();
      } finally {
        setBusy(false);
      }
    },
  };
}

function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return "The Referee Board could not be reached. Try again.";
}
