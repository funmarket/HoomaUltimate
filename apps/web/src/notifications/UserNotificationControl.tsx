import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { WhistleNotificationAction } from "@hooma/contracts/whistle";
import type { NotificationListQuery } from "@hooma/contracts/notifications";
import type { PasswordRecoveryCodeResponse } from "@hooma/contracts/auth-recovery";
import { useHoomaFrontend, type UserNotificationItem } from "@hooma/frontend/shell";
import {
  AccountMenuWhistleIcon,
  prepareInterfaceOverlay,
  useAnchoredPopover,
} from "@hooma/ui/shell";
import { useInboxText, type InboxText } from "./use-inbox-text";
import { NotificationCard } from "./NotificationCard";
import { lazyWithReload } from "@hooma/ui/lazy";

const NotificationWhistleRoom = lazyWithReload(() =>
  import("@hooma/frontend/entries/whistle")
    .then(() => import("./NotificationWhistleRoom"))
    .then((module) => ({ default: module.NotificationWhistleRoom })),
);

const inboxStatusFilters = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
] as const;
export const inboxCategories = [
  { key: "whistle", label: "Whistle" },
  { key: "rides", label: "Rides" },
  { key: "bookings", label: "Bookings" },
  { key: "arena", label: "Arena" },
  { key: "teams", label: "Teams" },
  { key: "games", label: "Games" },
  { key: "tournaments", label: "Tournaments" },
  { key: "moderation", label: "Moderation" },
  { key: "security", label: "Security" },
] as const;

type InboxFilter = (typeof inboxStatusFilters | typeof inboxCategories)[number]["key"];
function queryForFilter(filter: InboxFilter): NotificationListQuery {
  if (filter === "all") return {};
  if (filter === "unread") return { unread: "true" };
  return { category: filter };
}

// Only transient Whistle/recovery notices expire out of the inbox. Sanction expiry
// describes the restriction and must not erase moderation history.
function isCurrentInboxItem(item: UserNotificationItem): boolean {
  return (
    !["DIRECT_USER_WHISTLE", "RIDE_WHISTLE", "PASSWORD_RECOVERY"].includes(item.type) ||
    !item.expiresAt ||
    Date.parse(item.expiresAt) > Date.now()
  );
}

const actionErrorLines = {
  readAllError: "Notifications could not be marked as read. Try again.",
  readOneError: "Unable to mark this notification read.",
  unavailable: "This Whistle conversation is unavailable.",
  telegramRequired: "Open HOOMA in Telegram to view this recovery code.",
  recoveryError: "Unable to open recovery code. Start a new password recovery request if needed.",
} as const;

type ActionError = { readonly key: keyof typeof actionErrorLines; readonly detail?: string };

function actionErrorLabel(error: ActionError, t: InboxText, language: string) {
  return language === "en" && error.detail
    ? error.detail
    : t(error.key, actionErrorLines[error.key]);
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
  const { t, language } = useInboxText();
  const requestGeneration = useRef(0);
  const mutationGeneration = useRef(0);
  const inFlightLoad = useRef<{ generation: number; promise: Promise<void> } | null>(null);
  const refreshAfterLoad = useRef(false);
  const markReadInFlight = useRef(new Set<string>());
  const recoveryInFlight = useRef(new Set<string>());
  const recoveryResolved = useRef(new Set<string>());
  const recoveryPresentationGeneration = useRef(0);
  const readConfirmed = useRef(new Set<string>());
  const [items, setItems] = useState<readonly UserNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const filterRef = useRef<InboxFilter>("all");
  const [nextCursor, setNextCursor] = useState<string>();
  const hasLoadedOlder = useRef(false);
  const readAllPending = useRef(false);
  const bulkReadRevision = useRef(0);
  const [readingAll, setReadingAll] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<
    Readonly<Record<string, PasswordRecoveryCodeResponse>>
  >({});
  const [actionError, setActionError] = useState<ActionError>();
  const [conversation, setConversation] = useState<{
    notificationId: string;
    expiresAt: string;
    replyUsername?: string;
    replyContext?: Exclude<WhistleNotificationAction["conversation"], { kind: "USER_DIRECT" }>;
  } | null>(null);
  const overlayVisible = enabled && (open || conversation !== null);
  useEffect(() => {
    if (overlayVisible) void prepareInterfaceOverlay("inbox", language).catch(() => undefined);
  }, [overlayVisible, language]);

  const pendingWhistleAction = useRef<AbortController | null>(null);
  const conversationDialogRef = useRef<HTMLDialogElement>(null);
  const closeConversation = useCallback(() => {
    pendingWhistleAction.current?.abort();
    pendingWhistleAction.current = null;
    setConversation(null);
  }, []);
  useEffect(() => () => pendingWhistleAction.current?.abort(), []);
  useEffect(() => {
    if (!enabled) closeConversation();
  }, [enabled, closeConversation]);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  function clearRecoveryDisplay() {
    recoveryPresentationGeneration.current += 1;
    setRecoveryCodes({});
  }

  function dismissPanel() {
    clearRecoveryDisplay();
    const panel = popoverRef.current;
    if (panel?.matches(":popover-open")) panel.hidePopover();
    setOpen(false);
  }

  function closePanel() {
    dismissPanel();
    closeConversation();
  }

  const { anchorRef, popoverRef } = useAnchoredPopover({
    open,
    margin: 8,
    maxWidth: 400,
    onClose: dismissPanel,
    onPointerHoverOpen: () => {
      setOpen(true);
      void load();
    },
  });

  useEffect(() => {
    const dialog = conversationDialogRef.current;
    if (!dialog) return;
    if (conversation && !dialog.open) dialog.showModal();
    else if (!conversation && dialog.open) dialog.close();
  }, [conversation]);

  useEffect(() => {
    if (!telegramRuntime) clearRecoveryDisplay();
  }, [telegramRuntime]);

  useEffect(() => {
    const clearWhenHidden = () => {
      if (document.visibilityState !== "visible") clearRecoveryDisplay();
    };
    document.addEventListener("visibilitychange", clearWhenHidden);
    window.addEventListener("pagehide", clearRecoveryDisplay);
    return () => {
      document.removeEventListener("visibilitychange", clearWhenHidden);
      window.removeEventListener("pagehide", clearRecoveryDisplay);
    };
  }, []);

  useEffect(() => {
    const expiries = Object.values(recoveryCodes).map((value) => Date.parse(value.expiresAt));
    if (!expiries.length) return;
    const expire = () => {
      setRecoveryCodes((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([, value]) => Date.parse(value.expiresAt) > Date.now()),
        ),
      );
    };
    const timer = window.setTimeout(expire, Math.max(0, Math.min(...expiries) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [recoveryCodes]);

  async function load(generation = requestGeneration.current, cursor?: string): Promise<void> {
    if (!enabled || generation !== requestGeneration.current) return;
    const pending = inFlightLoad.current;
    if (pending?.generation === generation) return pending.promise;

    const mutationAtStart = mutationGeneration.current;
    const promise = (async () => {
      setLoadState((current) => (current === "ready" ? current : "loading"));
      try {
        const page = await api.notifications.list({
          ...queryForFilter(filterRef.current),
          ...(cursor ? { cursor } : {}),
        });
        if (generation !== requestGeneration.current) return;
        // A list started before a successful read may contain a stale unread total.
        if (mutationAtStart !== mutationGeneration.current) {
          refreshAfterLoad.current = true;
          return;
        }
        const preserveOlder = hasLoadedOlder.current;
        if (cursor || preserveOlder) {
          const incomingIds = new Set(page.items.map((item) => item.id));
          setItems((previous) => {
            const retained = previous.filter(
              (item) =>
                isCurrentInboxItem(item) &&
                !incomingIds.has(item.id) &&
                (filterRef.current !== "unread" ||
                  (item.readAt === null && !readConfirmed.current.has(item.id))),
            );
            return cursor ? [...retained, ...page.items] : [...page.items, ...retained];
          });
        } else {
          setItems(page.items);
        }
        if (cursor || !preserveOlder) setNextCursor(page.nextCursor);
        if (cursor) hasLoadedOlder.current = true;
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
    filterRef.current = "all";
    setFilter("all");
    setNextCursor(undefined);
    hasLoadedOlder.current = false;
    readAllPending.current = false;
    setReadingAll(false);
    closeConversation();
    if (!enabled) {
      setItems([]);
      setUnreadCount(0);
      setLoadState("ready");
      setLoadError("");
      setOpen(false);
      setRecoveryCodes({});
      setActionError(undefined);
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
    setActionError(undefined);
    void load(generation);
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void load(generation);
    };
    const timer = window.setInterval(refreshIfVisible, 30_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
      if (requestGeneration.current === generation) requestGeneration.current += 1;
    };
  }, [api, enabled, closeConversation]);

  function selectFilter(next: InboxFilter) {
    if (next === filterRef.current) return;
    filterRef.current = next;
    setFilter(next);
    setItems([]);
    setNextCursor(undefined);
    hasLoadedOlder.current = false;
    setLoadState("loading");
    closeConversation();
    clearRecoveryDisplay();
    mutationGeneration.current += 1;
    if (inFlightLoad.current) refreshAfterLoad.current = true;
    void load();
  }

  async function readAll() {
    if (readAllPending.current) return;
    const generation = requestGeneration.current;
    readAllPending.current = true;
    bulkReadRevision.current += 1;
    setReadingAll(true);
    setActionError(undefined);
    try {
      const { unreadCount: total } = await api.notifications.markAllRead();
      if (generation !== requestGeneration.current) return;
      mutationGeneration.current += 1;
      hasLoadedOlder.current = false;
      setNextCursor(undefined);
      setUnreadCount(total);
      if (inFlightLoad.current) refreshAfterLoad.current = true;
      void load(generation);
    } catch {
      if (generation === requestGeneration.current) setActionError({ key: "readAllError" });
    } finally {
      if (generation === requestGeneration.current) {
        readAllPending.current = false;
        setReadingAll(false);
      }
    }
  }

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
    const bulkAtStart = bulkReadRevision.current;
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
      if (wasUnread && bulkAtStart === bulkReadRevision.current && !readAllPending.current)
        setUnreadCount((current) => Math.max(0, current - 1));
      setActionError(undefined);
      void load(generation);
      return true;
    } catch (reason) {
      if (generation !== requestGeneration.current) return false;
      setActionError({
        key: "readOneError",
        ...(reason instanceof Error ? { detail: reason.message } : {}),
      });
      void load(generation);
      return false;
    } finally {
      markReadInFlight.current.delete(item.id);
    }
  }

  async function openWhistle(item: UserNotificationItem) {
    if (pendingWhistleAction.current) return;
    setActionError(undefined);
    setConversation(null);
    const controller = new AbortController();
    const generation = requestGeneration.current;
    pendingWhistleAction.current = controller;
    try {
      const action = await api.notifications.resolveWhistleAction(item.id, controller.signal);
      if (controller.signal.aborted || generation !== requestGeneration.current) return;
      setConversation({
        notificationId: item.id,
        expiresAt: action.expiresAt,
        ...(action.conversation.kind === "USER_DIRECT"
          ? { replyUsername: action.conversation.username }
          : { replyContext: action.conversation }),
      });
      dismissPanel();
      void markRead(item);
    } catch {
      if (!controller.signal.aborted && generation === requestGeneration.current)
        setActionError({ key: "unavailable" });
    } finally {
      if (pendingWhistleAction.current === controller) pendingWhistleAction.current = null;
    }
  }

  async function activateNotification(item: UserNotificationItem) {
    setActionError(undefined);
    const generation = requestGeneration.current;
    if (item.type === "DIRECT_USER_WHISTLE" || item.type === "RIDE_WHISTLE") {
      await openWhistle(item);
      return;
    }
    if (item.type !== "PASSWORD_RECOVERY") {
      if (!itemsRef.current.some((entry) => entry.id === item.id)) return;
      void markRead(item);
      if (item.actionHref) {
        if (generation !== requestGeneration.current) return;
        closePanel();
        if (onNavigate) onNavigate(item.actionHref);
        else window.location.assign(item.actionHref);
      }
      return;
    }
    if (
      recoveryCodes[item.id] ||
      recoveryResolved.current.has(item.id) ||
      recoveryInFlight.current.has(item.id)
    )
      return;
    if (!telegramRuntime) {
      setActionError({ key: "telegramRequired" });
      return;
    }
    const presentationGeneration = recoveryPresentationGeneration.current;
    const bulkAtStart = bulkReadRevision.current;
    recoveryInFlight.current.add(item.id);
    try {
      const recovery = await api.identity.passwordRecoveryCodeFromNotification(item.id);
      if (generation !== requestGeneration.current) return;
      mutationGeneration.current += 1;
      recoveryResolved.current.add(item.id);
      if (
        presentationGeneration === recoveryPresentationGeneration.current &&
        Date.parse(recovery.expiresAt) > Date.now()
      ) {
        setRecoveryCodes({ [item.id]: recovery });
      }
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
        if (bulkAtStart === bulkReadRevision.current && !readAllPending.current)
          setUnreadCount((current) => Math.max(0, current - 1));
      }
      void load(generation);
    } catch {
      if (generation !== requestGeneration.current) return;
      setActionError({ key: "recoveryError" });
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
        aria-label={t("notificationsUnread", "Notifications, {{count}} unread", {
          count: unreadCount,
        })}
        aria-expanded={open}
        onClick={() => {
          const opening = !open;
          if (opening) setOpen(true);
          else closePanel();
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
          aria-label={t("notifications", "Notifications")}
          popover="auto"
        >
          <header className="hooma-notification-heading">
            <div>
              <strong>{t("notifications", "Notifications")}</strong>
              <span>{t("unreadCount", "{{count}} unread", { count: unreadCount })}</span>
            </div>
            <div className="hooma-notification-heading-actions">
              <button
                className="hooma-inbox-action hooma-inbox-read-all"
                type="button"
                aria-label={
                  readingAll ? t("markingRead", "Marking as read…") : t("readAll", "Read All")
                }
                disabled={!unreadCount || readingAll}
                onClick={() => void readAll()}
              >
                <span aria-hidden="true">
                  {readingAll ? t("markingRead", "Marking as read…") : t("readAll", "Read All")}
                </span>
                <span className="hooma-inbox-read-all-reserve" aria-hidden="true">
                  {t("markingRead", "Marking as read…")}
                </span>
              </button>
              <button
                className="hooma-inbox-action hooma-inbox-icon-action"
                type="button"
                aria-label={t("refresh", "Refresh notifications")}
                disabled={loadState === "loading"}
                onClick={() => void load()}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M20 7v5h-5m-11 5v-5h5m10-1a7 7 0 0 0-12.2-4.6L4 8m16 8-2.8 2.6A7 7 0 0 1 4.8 14" />
                </svg>
              </button>
            </div>
          </header>
          <div
            className="hooma-notification-filters"
            role="group"
            aria-label={t("filters", "Notification filters")}
          >
            {inboxStatusFilters.map(({ key, label }) => (
              <button
                className="hooma-inbox-action hooma-inbox-filter"
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => selectFilter(key)}
              >
                {t(key, label)}
              </button>
            ))}
            <label className="hooma-inbox-category-control">
              <select
                className="hooma-inbox-category"
                aria-label={t("category", "Notification category")}
                value={filter === "unread" || filter === "all" ? "" : filter}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const category = inboxCategories.find(({ key }) => key === value);
                  if (category) selectFilter(category.key);
                  else selectFilter("all");
                }}
              >
                <option value="">{t("categories", "Categories")}</option>
                {inboxCategories.map(({ key, label }) => (
                  <option key={key} value={key}>
                    {t(key, label)}
                  </option>
                ))}
              </select>
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </label>
          </div>
          <div className="hooma-notification-list" aria-busy={loadState === "loading"}>
            {actionError ? (
              <p className="error" role="alert">
                {actionErrorLabel(actionError, t, language)}
              </p>
            ) : null}
            {loadError ? (
              <p className="error" role="alert">
                {t("refreshFailed", "Notifications could not be refreshed.")}{" "}
                {language === "en" ? loadError : null}{" "}
                <button className="hooma-inbox-action" type="button" onClick={() => void load()}>
                  {t("retry", "Retry")}
                </button>
              </p>
            ) : null}
            {items.length ? (
              items.map((item) => (
                <NotificationCard
                  key={item.id}
                  item={item}
                  t={t}
                  recovery={recoveryCodes[item.id]}
                  telegramRuntime={telegramRuntime}
                  recoveryResolved={recoveryResolved.current.has(item.id)}
                  onActivate={() => void activateNotification(item)}
                />
              ))
            ) : (
              <p>
                {loadState === "loading"
                  ? t("loadingNotifications", "Loading notifications…")
                  : loadState === "error"
                    ? t("failedEmpty", "No notifications are available yet. Retry to check again.")
                    : t("noNotifications", "No notifications yet.")}
              </p>
            )}
            {nextCursor ? (
              <button
                className="hooma-inbox-action"
                type="button"
                onClick={() => void load(requestGeneration.current, nextCursor)}
              >
                {t("loadMore", "Load more")}
              </button>
            ) : null}
          </div>
          <footer className="hooma-notification-board-shortcut">
            <button
              className="hooma-inbox-action"
              type="button"
              onClick={() => {
                closePanel();
                if (onNavigate) onNavigate("/whistle");
                else window.location.assign("/whistle");
              }}
            >
              <AccountMenuWhistleIcon />
              {t("board", "My Whistle Board")}
            </button>
          </footer>
        </section>
      ) : null}
      {conversation ? (
        <dialog
          ref={conversationDialogRef}
          className="hooma-notification-conversation-dialog"
          aria-label={t("conversation", "Whistle conversation")}
          onCancel={closeConversation}
          onClose={closeConversation}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeConversation();
          }}
        >
          <Suspense
            fallback={<p className="status">{t("loadingConversation", "Loading conversation…")}</p>}
          >
            <NotificationWhistleRoom
              key={JSON.stringify([
                conversation.notificationId,
                conversation.replyUsername,
                conversation.replyContext,
              ])}
              notificationId={conversation.notificationId}
              expiresAt={conversation.expiresAt}
              {...(conversation.replyUsername ? { replyUsername: conversation.replyUsername } : {})}
              {...(conversation.replyContext ? { replyContext: conversation.replyContext } : {})}
              onClose={closeConversation}
            />
          </Suspense>
        </dialog>
      ) : null}
    </div>
  );
}
