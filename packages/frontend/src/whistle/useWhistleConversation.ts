import type { HoomaGPreset } from "@hooma/contracts/whistle";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { HoomaApiError, type WhistleList, type WhistleSendReceipt } from "../api";
import { useHoomaFrontend } from "../context";
import { emptyWhistleList, mergeNewestWhistlePage, mergeOlderWhistlePage } from "./history";
import { countWhistleGraphemes, MAX_WHISTLE_GRAPHEMES } from "./WhistleComposer";

const WHISTLE_ACTIVE_REFRESH_INTERVAL_MS = 10_000;
const WHISTLE_QUIET_REFRESH_INTERVAL_MS = 30_000;
const WHISTLE_HIDDEN_REFRESH_INTERVAL_MS = 60_000;

export function useWhistleConversation({
  list,
  send,
  sendHoomaG,
  enabled = true,
  canCompose = true,
  initiallyAuthorized = true,
  poll = false,
  embedded = false,
}: {
  readonly list: (cursor?: string) => Promise<WhistleList>;
  readonly send?: (body: string) => Promise<unknown>;
  readonly sendHoomaG?: (preset: HoomaGPreset) => Promise<WhistleSendReceipt>;
  readonly enabled?: boolean;
  readonly canCompose?: boolean;
  readonly initiallyAuthorized?: boolean;
  readonly poll?: boolean;
  /** Part of a page anyone may browse: a signed-out read hides the room instead of leaving the page. */
  readonly embedded?: boolean;
}) {
  const { protectedError } = useHoomaFrontend();
  const [feed, setFeed] = useState(emptyWhistleList);
  const [body, setBody] = useState("");
  const [animatedWhistleId, setAnimatedWhistleId] = useState<string>();
  const [loading, setLoading] = useState(enabled);
  const [loadingOlder, setLoadingOlder] = useState(false);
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
    (reason: unknown, fallback: string, promptSignIn = true) => {
      if (reason instanceof HoomaApiError && [401, 403, 404].includes(reason.status)) {
        readVersion.current += 1;
        setAuthorized(false);
        setDeniedStatus(reason.status);
        setFeed(emptyWhistleList());
        setBody("");
        setAnimatedWhistleId(undefined);
      }
      setError(
        promptSignIn || !(reason instanceof Error)
          ? protectedError(reason, fallback)
          : reason.message,
      );
    },
    [protectedError],
  );

  const load = useCallback(
    (quiet = false, keepSendError = false): Promise<void> => {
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
          if (!keepSendError) setError("");
        })
        .catch((reason: unknown) => {
          if (current === generation.current && version === readVersion.current)
            handleError(reason, "Could not load Whistles", !embedded);
        })
        .finally(() => {
          if (listRequest.current !== request) return;
          listRequest.current = null;
          if (current === generation.current) setLoading(false);
        });
      listRequest.current = request;
      return request;
    },
    [embedded, enabled, handleError, list, conversationNow],
  );

  useLayoutEffect(() => {
    serverClock.current = null;
    setFeed(emptyWhistleList());
    setBody("");
    setAnimatedWhistleId(undefined);
    setError("");
    setLoading(enabled);
    setLoadingOlder(false);
    setSending(false);
    setAuthorized(initiallyAuthorized);
    void load();
    return () => {
      generation.current += 1;
      listRequest.current = null;
      olderPending.current = false;
      sendPending.current = false;
    };
  }, [enabled, initiallyAuthorized, load, send, sendHoomaG]);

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !enabled ||
      !authorized ||
      !canCompose ||
      !send ||
      !body.trim() ||
      sendPending.current ||
      feed.remainingToday <= 0 ||
      countWhistleGraphemes(body) > MAX_WHISTLE_GRAPHEMES
    )
      return;
    const current = generation.current;
    const submittedBody = body;
    sendPending.current = true;
    setSending(true);
    setError("");
    try {
      await send(submittedBody);
    } catch (reason) {
      if (current === generation.current) handleError(reason, "Could not send Whistle");
      return;
    } finally {
      if (current === generation.current) {
        sendPending.current = false;
        setSending(false);
      }
    }
    if (current !== generation.current) return;
    setBody((currentBody) => (currentBody === submittedBody ? "" : currentBody));
    readVersion.current += 1;
    listRequest.current = null;
    void load(true);
  }

  async function sendPreset(preset: HoomaGPreset): Promise<boolean> {
    if (
      !enabled ||
      !authorized ||
      !canCompose ||
      !sendHoomaG ||
      sendPending.current ||
      feed.remainingToday <= 0 ||
      loading ||
      !feed.resetsAt
    )
      return false;
    const current = generation.current;
    sendPending.current = true;
    setSending(true);
    setError("");
    let ambiguous = false;
    const reportUnconfirmed = () => {
      ambiguous = true;
      setError("No send confirmation. Check the conversation before trying again.");
    };
    try {
      const receipt = await sendHoomaG(preset);
      if (generation.current !== current) return false;
      const item = receipt.whistle;
      if (!item || item.hoomaG !== preset) {
        reportUnconfirmed();
        return false;
      }
      setAnimatedWhistleId(item.id);
      setFeed((previous) => ({
        ...previous,
        items: previous.items.some(({ id }) => id === item.id)
          ? previous.items
          : [...previous.items, item],
        remainingToday: receipt.remainingToday,
        resetsAt: receipt.resetsAt,
      }));
      return true;
    } catch (reason) {
      if (generation.current === current) {
        if (reason instanceof HoomaApiError && reason.status < 500) {
          handleError(reason, "Could not send HOOMA-G");
        } else {
          reportUnconfirmed();
        }
      }
      return false;
    } finally {
      if (generation.current === current) {
        readVersion.current += 1;
        listRequest.current = null;
        // An accepted send can lose its response. Read the conversation once, never resend or
        // animate a message inferred from history. Keep the draft and picker open.
        if (ambiguous) await load(true, true);
        if (generation.current === current) {
          sendPending.current = false;
          setSending(false);
        }
      }
    }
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
