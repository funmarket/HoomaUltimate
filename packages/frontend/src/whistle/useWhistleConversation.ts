import type { HoomaGPreset, WhistleDraft } from "@hooma/contracts/whistle";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { HoomaApiError, type WhistleList, type WhistleSendReceipt } from "../api";
import { useHoomaFrontend } from "../context";
import { useIdentityScope } from "../identity-scope";
import { emptyWhistleList, mergeNewestWhistlePage, mergeOlderWhistlePage } from "./history";
import { countWhistleGraphemes, MAX_WHISTLE_GRAPHEMES } from "./WhistleComposer";

const WHISTLE_ACTIVE_REFRESH_INTERVAL_MS = 10_000;
const WHISTLE_QUIET_REFRESH_INTERVAL_MS = 30_000;
const WHISTLE_HIDDEN_REFRESH_INTERVAL_MS = 60_000;

export function useWhistleConversation({
  list,
  send,
  enabled = true,
  canCompose = true,
  initiallyAuthorized = true,
  poll = false,
}: {
  readonly list: (cursor?: string) => Promise<WhistleList>;
  readonly send?: (draft: WhistleDraft) => Promise<unknown>;
  readonly enabled?: boolean;
  readonly canCompose?: boolean;
  readonly initiallyAuthorized?: boolean;
  readonly poll?: boolean;
}) {
  const account = useIdentityScope();
  const { protectedError } = useHoomaFrontend();
  const [feed, setFeed] = useState(emptyWhistleList);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(enabled);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [animatedWhistleId, setAnimatedWhistleId] = useState<string>();
  const [sending, setSending] = useState(false);
  const [authorized, setAuthorized] = useState(initiallyAuthorized);
  const [error, setError] = useState("");
  const [deniedStatus, setDeniedStatus] = useState<number | null>(null);
  const generation = useRef(0);
  const listRequest = useRef<Promise<void> | null>(null);
  const olderPending = useRef(false);
  const sendPending = useRef(false);
  const readVersion = useRef(0);
  const serverClock = useRef<{ at: number; received: number } | null>(null);
  const conversationNow = useCallback(() => {
    const clock = serverClock.current;
    return clock ? clock.at + performance.now() - clock.received : Date.now();
  }, []);

  const handleError = useCallback(
    (reason: unknown, fallback: string) => {
      if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) {
        readVersion.current += 1;
        setAuthorized(false);
        setDeniedStatus(reason.status);
        setFeed(emptyWhistleList());
        setBody("");
      }
      setError(protectedError(reason, fallback));
    },
    [protectedError],
  );

  const load = useCallback(
    (quiet = false, preserveError = false): Promise<void> => {
      if (!enabled) return Promise.resolve();
      if (listRequest.current) return listRequest.current;
      const current = generation.current;
      const version = readVersion.current;
      if (!quiet) setLoading(true);
      const request = Promise.resolve()
        .then(() => list())
        .then((next) => {
          if (current !== generation.current || version !== readVersion.current) return;
          const at = Date.parse(next.serverNow ?? "");
          if (Number.isFinite(at))
            serverClock.current = {
              at: serverClock.current ? Math.max(at, conversationNow()) : at,
              received: performance.now(),
            };
          setFeed((previous) => mergeNewestWhistlePage(previous, next));
          setAuthorized(true);
          setDeniedStatus(null);
          if (!preserveError) setError("");
        })
        .catch((reason: unknown) => {
          if (current === generation.current && version === readVersion.current)
            handleError(reason, "Could not load Whistles");
        })
        .finally(() => {
          if (listRequest.current !== request) return;
          listRequest.current = null;
          if (current === generation.current) setLoading(false);
        });
      listRequest.current = request;
      return request;
    },
    [enabled, handleError, list, conversationNow],
  );

  useLayoutEffect(() => {
    serverClock.current = null;
    setFeed(emptyWhistleList());
    setBody("");
    setError("");
    setLoading(enabled);
    setLoadingOlder(false);
    setSending(false);
    setAnimatedWhistleId(undefined);
    setAuthorized(initiallyAuthorized);
    void load();
    return () => {
      generation.current += 1;
      listRequest.current = null;
      olderPending.current = false;
      sendPending.current = false;
    };
  }, [account, enabled, initiallyAuthorized, load, send]);

  useEffect(() => {
    if (!enabled) return;
    const boundaries = [feed.resetsAt, ...feed.items.map((item) => item.expiresAt)]
      .map(Date.parse)
      .filter((value) => Number.isFinite(value) && value > conversationNow());
    if (!boundaries.length) return;
    const delay = Math.min(...boundaries) - conversationNow();
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(
      () => {
        readVersion.current += 1;
        listRequest.current = null;
        setFeed((previous) => ({
          ...previous,
          items: previous.items.filter((item) => Date.parse(item.expiresAt) > conversationNow()),
        }));
        void load(true);
      },
      Math.max(0, delay),
    );
    return () => clearTimeout(timer);
  }, [enabled, feed.resetsAt, feed.items, load, conversationNow]);

  const hasActivity = feed.items.length > 0;
  useEffect(() => {
    if (!enabled || !poll) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (stopped) return;
      if (timer) clearTimeout(timer);
      const delay =
        document.visibilityState === "hidden"
          ? WHISTLE_HIDDEN_REFRESH_INTERVAL_MS
          : hasActivity
            ? WHISTLE_ACTIVE_REFRESH_INTERVAL_MS
            : WHISTLE_QUIET_REFRESH_INTERVAL_MS;
      timer = setTimeout(() => void load(true).finally(schedule), delay);
    };
    schedule();
    const refreshWhenActive = () => {
      if (document.visibilityState !== "hidden") void load(true);
      schedule();
    };
    document.addEventListener("visibilitychange", refreshWhenActive);
    window.addEventListener("focus", refreshWhenActive);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", refreshWhenActive);
      window.removeEventListener("focus", refreshWhenActive);
      if (timer) clearTimeout(timer);
    };
  }, [enabled, hasActivity, load, poll]);

  async function loadOlder() {
    const cursor = feed.nextCursor;
    if (!enabled || !authorized || !cursor || olderPending.current) return;
    const current = generation.current;
    const version = readVersion.current;
    olderPending.current = true;
    setLoadingOlder(true);
    try {
      const next = await list(cursor);
      if (current !== generation.current || version !== readVersion.current) return;
      setFeed((previous) => mergeOlderWhistlePage(previous, next));
      setError("");
    } catch (reason) {
      if (current === generation.current && version === readVersion.current)
        handleError(reason, "Could not load older Whistles");
    } finally {
      if (current === generation.current) {
        olderPending.current = false;
        setLoadingOlder(false);
      }
    }
  }

  async function sendDraft(draft: WhistleDraft): Promise<boolean> {
    if (
      !enabled ||
      !authorized ||
      !canCompose ||
      !send ||
      sendPending.current ||
      feed.remainingToday <= 0 ||
      (typeof draft === "string" &&
        (!draft.trim() || countWhistleGraphemes(draft) > MAX_WHISTLE_GRAPHEMES))
    )
      return false;
    const current = generation.current;
    sendPending.current = true;
    setSending(true);
    setError("");
    try {
      const ack = (await send(draft)) as Partial<WhistleSendReceipt> | undefined;
      if (current !== generation.current) return false;
      const item = ack?.whistle;
      if (
        ack &&
        item &&
        typeof ack.remainingToday === "number" &&
        typeof ack.resetsAt === "string"
      ) {
        const { remainingToday, dailyLimit, resetsAt } = ack;
        setFeed((previous) => ({
          ...previous,
          items: previous.items.some(({ id }) => id === item.id)
            ? previous.items
            : [...previous.items, item],
          remainingToday,
          resetsAt,
          ...(dailyLimit !== undefined && { dailyLimit }),
        }));
        if (typeof draft !== "string" && item.hoomaG === draft.hoomaG)
          setAnimatedWhistleId(item.id);
      }
      if (typeof draft !== "string" && (!item || item.hoomaG !== draft.hoomaG)) {
        setError("No send confirmation. Check the conversation before trying again.");
        return false;
      }
      if (typeof draft === "string") setBody((value) => (value === draft ? "" : value));
      return true;
    } catch (reason) {
      if (current === generation.current) {
        if (reason instanceof HoomaApiError && reason.status < 500) {
          handleError(reason, "Could not send Whistle");
          if (reason.status === 429 && reason.code === "WHISTLE_DAILY_LIMIT")
            setFeed((previous) => ({ ...previous, remainingToday: 0 }));
        } else {
          // This response could have been lost after a commit. Never automatically resend.
          setError("No send confirmation. Check the conversation before trying again.");
        }
      }
      return false;
    } finally {
      if (current === generation.current) {
        readVersion.current += 1;
        listRequest.current = null;
        sendPending.current = false;
        setSending(false);
        void load(true, true);
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendDraft(body);
  }

  function sendPreset(hoomaG: HoomaGPreset) {
    return sendDraft({ hoomaG });
  }

  return {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    sending,
    authorized,
    deniedStatus,
    error,
    load,
    loadOlder,
    submit,
    sendPreset,
    animatedWhistleId,
  };
}
