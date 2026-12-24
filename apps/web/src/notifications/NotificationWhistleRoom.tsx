import { useInboxText, whistleRoomCopy, whistleComposerCopy } from "./use-inbox-text";
import type { WhistleNotificationAction } from "@hooma/contracts/whistle";
import { useCallback, useEffect, useMemo } from "react";
import { useWhistleConversation, WhistleRoom, WhistleComposer } from "@hooma/frontend/whistle";
import { createProfileApi } from "@hooma/frontend/profile";
import { useHoomaFrontend } from "@hooma/frontend/shell";

export function NotificationWhistleRoom({
  notificationId,
  expiresAt,
  onClose,
  replyUsername,
  replyContext,
}: {
  readonly notificationId: string;
  readonly expiresAt: string;
  readonly onClose: () => void;
  readonly replyUsername?: string;
  readonly replyContext?: Exclude<
    WhistleNotificationAction["conversation"],
    { kind: "USER_DIRECT" }
  >;
}) {
  const { t, language } = useInboxText();
  const { api, transport } = useHoomaFrontend();
  const profile = useMemo(() => createProfileApi(transport), [transport]);
  const list = useCallback(
    (cursor?: string) => api.notifications.listWhistleConversation(notificationId, cursor),
    [api, notificationId],
  );
  const send = useCallback(
    (body: string) => {
      if (replyUsername) return profile.sendDirectWhistle(replyUsername, body, notificationId);
      if (replyContext?.kind === "RIDE")
        return api.whistles.sendToRide(replyContext.contextId, body, notificationId);
      if (replyContext?.kind === "RIDE_REQUEST_RESPONSE")
        return api.whistles.sendToRideRequestResponse(replyContext.contextId, body, notificationId);
      throw new Error("Whistle reply unavailable");
    },
    [api, notificationId, profile, replyUsername, replyContext],
  );
  const {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    error,
    sending,
    authorized,
    load,
    loadOlder,
    submit,
  } = useWhistleConversation({
    list,
    send,
    canCompose: Boolean(replyUsername || replyContext),
    initiallyAuthorized: false,
    poll: true,
  });

  useEffect(() => {
    const expiry = window.setTimeout(onClose, Math.max(0, Date.parse(expiresAt) - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [expiresAt, onClose]);

  return (
    <section
      className="hooma-notification-whistle-room"
      aria-label={t("conversation", "Whistle conversation")}
    >
      <header className="hooma-notification-conversation-header">
        <button
          type="button"
          className="hooma-inbox-action hooma-inbox-icon-action"
          aria-label={t("close", "Close conversation")}
          onClick={onClose}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none">
            <path
              d="m15 18-6-6 6-6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <strong>
          {feed.items.find((item) => item.author?.presentation?.username === replyUsername)?.author
            ?.presentation?.displayName ||
            replyUsername ||
            (replyContext?.kind === "RIDE_REQUEST_RESPONSE"
              ? t("coordination", "Selected driver coordination")
              : t("conversation", "Whistle conversation"))}
        </strong>
      </header>
      {error ? (
        <p role="alert">
          {authorized && language === "en"
            ? error
            : t("unavailable", "This Whistle conversation is unavailable.")}
        </p>
      ) : null}
      {error ? (
        <button
          className="hooma-inbox-action"
          type="button"
          disabled={loading}
          onClick={() => void load()}
        >
          {t("retryConversation", "Retry conversation")}
        </button>
      ) : null}
      <WhistleRoom
        text={whistleRoomCopy(t)}
        items={feed.items}
        loading={loading}
        emptyText={t(
          "emptyNotificationConversation",
          "No Whistles are available in this conversation.",
        )}
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />
      {(replyUsername || replyContext) && authorized ? (
        <WhistleComposer
          text={whistleComposerCopy(t)}
          label={t("replyLabel", "Reply to this conversation")}
          placeholder={t("reply", "Reply…")}
          value={body}
          onChange={setBody}
          onSubmit={submit}
          sending={sending}
          remaining={feed.remainingToday}
          variant="direct"
          compact
        />
      ) : null}
    </section>
  );
}
