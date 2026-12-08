import { useEffect, useRef, useState } from "react";
import type { PasswordRecoveryCodeResponse } from "@hooma/contracts/auth-recovery";
import { useHoomaFrontend, type UserNotificationItem } from "@hooma/frontend";
import { useAnchoredPopover } from "@hooma/ui";

function notificationTitle(item: UserNotificationItem): string {
  if (item.type === "PASSWORD_RECOVERY") return "Password recovery";
  if (item.type === "PITCH_BOOKING_CREATED") return "New Pitch booking";
  if (item.type === "PITCH_BOOKING_CANCELLED") return "Pitch booking cancelled";
  if (item.type === "PITCH_BOOKING_PAYMENT_CONFIRMED") return "Pitch payment confirmed";
  if (item.type === "PITCH_SLOT_AVAILABLE") return "Pitch time opened";
  if (item.type === "MODERATION_YELLOW_CARD") return "Yellow card warning";
  if (item.type === "MODERATION_SECOND_YELLOW_CARD") return "Second yellow card warning";
  if (item.type === "MODERATION_RED_CARD_BAN") return "Red card — banned for one week";
  if (item.type === "MODERATION_TEMPORARY_BAN") return "Temporary ban";
  if (item.type === "MODERATION_READ_ONLY") return "Read-only restriction";
  if (item.type === "MODERATION_ACCOUNT_DISABLED") return "Account disabled";
  if (item.type === "MODERATION_SANCTION_CLEARED") return "Sanction cleared";
  if (item.type === "RIDE_WHISTLE") return "New ride whistle";
  return "New whistle";
}

function notificationDetail(
  item: UserNotificationItem,
  recovery: PasswordRecoveryCodeResponse | undefined,
  telegramRuntime: boolean,
): string {
  if (item.type === "PASSWORD_RECOVERY") {
    if (recovery) {
      return `Recovery code: ${recovery.code} · Expires ${new Date(
        recovery.expiresAt,
      ).toLocaleTimeString()}`;
    }
    return telegramRuntime
      ? "Tap to view your one-time Web password recovery code"
      : "Open HOOMA in Telegram to view your recovery code";
  }
  if (item.type === "MODERATION_SANCTION_CLEARED") {
    return `Lifted ${new Date(item.createdAt).toLocaleString()}`;
  }
  if (item.type === "PITCH_SLOT_AVAILABLE") {
    return "A time you watched may be available. Check the current venue schedule.";
  }
  if (item.expiresAt) return `Until ${new Date(item.expiresAt).toLocaleString()}`;
  if (item.type === "MODERATION_YELLOW_CARD") return "First strike";
  if (item.type === "MODERATION_SECOND_YELLOW_CARD") return "Second strike";
  if (item.type === "MODERATION_RED_CARD_BAN") return "Third strike";
  return new Date(item.createdAt).toLocaleString();
}

export function UserNotificationControl({
  enabled,
  telegramRuntime = false,
  onNavigate,
}: {
  readonly enabled: boolean;
  readonly telegramRuntime?: boolean;
  readonly onNavigate?: (href: string) => void;
}) {
  const { api } = useHoomaFrontend();
  const requestGeneration = useRef(0);
  const mutationGeneration = useRef(0);
  const inFlightLoad = useRef<{ generation: number; promise: Promise<void> } | null>(null);
  const refreshAfterLoad = useRef(false);
  const markReadInFlight = useRef(new Set<string>());
  const recoveryInFlight = useRef(new Set<string>());
  const recoveryResolved = useRef(new Set<string>());
  const readConfirmed = useRef(new Set<string>());
  const [items, setItems] = useState<readonly UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<
    Readonly<Record<string, PasswordRecoveryCodeResponse>>
  >({});
  const [actionError, setActionError] = useState("");
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const { anchorRef, popoverRef, style } = useAnchoredPopover({
    open,
    onClose: () => setOpen(false),
  });

  async function load(generation = requestGeneration.current): Promise<void> {
    if (!enabled || generation !== requestGeneration.current) return;
    const pending = inFlightLoad.current;
    if (pending?.generation === generation) return pending.promise;

    const mutationAtStart = mutationGeneration.current;
    const promise = (async () => {
      setLoadState((current) => (current === "ready" ? current : "loading"));
      try {
        const page = await api.notifications.list();
        if (generation !== requestGeneration.current) return;
        // A list started before a successful read may contain a stale unread total.
        if (mutationAtStart !== mutationGeneration.current) {
          refreshAfterLoad.current = true;
          return;
        }
        setItems(page.items);
        setUnreadCount(page.unreadCount);
        setLoadError("");
        setLoadState("ready");
      } catch (reason) {
        if (generation !== requestGeneration.current) return;
        // Keep the last known server state visible; a transient failure is not zero unread.
        setLoadError(reason instanceof Error ? reason.message : "Unable to refresh notifications.");
        setLoadState("error");
      }
    })();
    inFlightLoad.current = { generation, promise };
    try {
      await promise;
    } finally {
      if (inFlightLoad.current?.promise === promise) inFlightLoad.current = null;
      if (generation === requestGeneration.current && refreshAfterLoad.current) {
        refreshAfterLoad.current = false;
        void load(generation);
      }
    }
  }

  useEffect(() => {
    const generation = ++requestGeneration.current;
    mutationGeneration.current = 0;
    refreshAfterLoad.current = false;
    markReadInFlight.current.clear();
    recoveryInFlight.current.clear();
    recoveryResolved.current.clear();
    readConfirmed.current.clear();
    if (!enabled) {
      setItems([]);
      setUnreadCount(0);
      setLoadState("ready");
      setLoadError("");
      setOpen(false);
      setRecoveryCodes({});
      setActionError("");
      return () => {
        if (requestGeneration.current === generation) requestGeneration.current += 1;
      };
    }
    setItems([]);
    setUnreadCount(0);
    setLoadState("loading");
    setLoadError("");
    setOpen(false);
    setRecoveryCodes({});
    setActionError("");
    void load(generation);
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void load(generation);
    };
    const timer = window.setInterval(() => void load(generation), 30_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      if (requestGeneration.current === generation) requestGeneration.current += 1;
    };
  }, [api, enabled]);

  async function markRead(item: UserNotificationItem) {
    const currentItem = itemsRef.current.find((entry) => entry.id === item.id);
    if (
      readConfirmed.current.has(item.id) ||
      item.readAt !== null ||
      (currentItem !== undefined && currentItem.readAt !== null)
    ) {
      return true;
    }
    if (!currentItem) return false;
    if (markReadInFlight.current.has(item.id)) return false;
    const generation = requestGeneration.current;
    markReadInFlight.current.add(item.id);
    try {
      await api.notifications.markRead(item.id);
      if (generation !== requestGeneration.current) return false;
      mutationGeneration.current += 1;
      const wasUnread =
        !readConfirmed.current.has(item.id) &&
        itemsRef.current.some((entry) => entry.id === item.id && entry.readAt === null);
      readConfirmed.current.add(item.id);
      setItems((current) =>
        current.map((entry) => {
          if (entry.id !== item.id || entry.readAt !== null) return entry;
          return { ...entry, readAt: new Date().toISOString() };
        }),
      );
      if (wasUnread) setUnreadCount((current) => Math.max(0, current - 1));
      setActionError("");
      void load(generation);
      return true;
    } catch (reason) {
      if (generation !== requestGeneration.current) return false;
      setActionError(
        reason instanceof Error ? reason.message : "Unable to mark this notification read.",
      );
      void load(generation);
      return false;
    } finally {
      markReadInFlight.current.delete(item.id);
    }
  }

  async function selectNotification(item: UserNotificationItem) {
    setActionError("");
    const generation = requestGeneration.current;
    if (item.type !== "PASSWORD_RECOVERY") {
      if (item.actionHref && (await markRead(item))) {
        if (generation !== requestGeneration.current) return;
        if (onNavigate) onNavigate(item.actionHref);
        else window.location.assign(item.actionHref);
      } else if (!item.actionHref) await markRead(item);
      return;
    }
    if (
      recoveryCodes[item.id] ||
      recoveryResolved.current.has(item.id) ||
      recoveryInFlight.current.has(item.id)
    )
      return;
    if (!telegramRuntime) {
      setActionError("Open HOOMA in Telegram to view this recovery code.");
      return;
    }
    recoveryInFlight.current.add(item.id);
    try {
      const recovery = await api.identity.passwordRecoveryCodeFromNotification(item.id);
      if (generation !== requestGeneration.current) return;
      mutationGeneration.current += 1;
      recoveryResolved.current.add(item.id);
      setRecoveryCodes((current) => ({ ...current, [item.id]: recovery }));
      const wasUnread =
        item.readAt === null &&
        !readConfirmed.current.has(item.id) &&
        itemsRef.current.some((entry) => entry.id === item.id && entry.readAt === null);
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry,
        ),
      );
      if (wasUnread) {
        readConfirmed.current.add(item.id);
        setUnreadCount((current) => Math.max(0, current - 1));
      }
      void load(generation);
    } catch (reason) {
      if (generation !== requestGeneration.current) return;
      setActionError(reason instanceof Error ? reason.message : "Unable to open recovery code");
    } finally {
      recoveryInFlight.current.delete(item.id);
    }
  }

  if (!enabled) return null;

  return (
    <div className="hooma-notification-control" ref={anchorRef}>
      <button
        className="hooma-notification-trigger"
        type="button"
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
        onClick={() => {
          const opening = !open;
          setOpen(opening);
          if (opening) void load();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unreadCount > 0 ? <span className="hooma-notification-count">{unreadCount}</span> : null}
      </button>
      {open ? (
        <section
          ref={popoverRef}
          className="hooma-notification-popover"
          aria-label="Notifications"
          popover="auto"
          style={style}
        >
          <header>
            <strong>Notifications</strong>
            <span>{unreadCount} unread</span>
            <button
              type="button"
              className="hooma-notification-refresh"
              aria-label="Refresh notifications"
              disabled={loadState === "loading"}
              onClick={() => void load()}
            >
              Refresh
            </button>
          </header>
          {actionError ? <p className="error">{actionError}</p> : null}
          {loadError ? (
            <p className="error" role="alert">
              Notifications could not be refreshed. {loadError}{" "}
              <button type="button" onClick={() => void load()}>
                Retry
              </button>
            </p>
          ) : null}
          <div className="hooma-notification-list">
            {items.length ? (
              items.map((item) => (
                <button
                  className="hooma-notification-item"
                  data-unread={item.readAt === null ? "true" : "false"}
                  type="button"
                  key={item.id}
                  onClick={() => void selectNotification(item)}
                >
                  <strong>{notificationTitle(item)}</strong>
                  <span>{notificationDetail(item, recoveryCodes[item.id], telegramRuntime)}</span>
                </button>
              ))
            ) : (
              <p>
                {loadState === "loading"
                  ? "Loading notifications…"
                  : loadState === "error"
                    ? "No notifications are available yet. Retry to check again."
                    : "No notifications yet."}
              </p>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
