import { useCallback, useEffect, useMemo } from "react";
import {
  createProfileApi,
  useHoomaFrontend,
  useWhistleConversation,
  WhistleRoom,
  WhistleComposer,
} from "@hooma/frontend";

export function NotificationWhistleRoom({
  notificationId,
  expiresAt,
  onClose,
  replyUsername,
}: {
  readonly notificationId: string;
  readonly expiresAt: string;
  readonly onClose: () => void;
  readonly replyUsername?: string;
}) {
  const { api, transport } = useHoomaFrontend();
  const profile = useMemo(() => createProfileApi(transport), [transport]);
  const list = useCallback(
    (cursor?: string) => api.notifications.listWhistleConversation(notificationId, cursor),
    [api, notificationId],
  );
  const send = useCallback(
    (body: string) => {
      if (!replyUsername) throw new Error("Whistle reply unavailable");
      return profile.sendDirectWhistle(replyUsername, body, notificationId);
    },
    [notificationId, profile, replyUsername],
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
    canCompose: Boolean(replyUsername),
    initiallyAuthorized: false,
    poll: true,
  });

  useEffect(() => {
    const expiry = window.setTimeout(onClose, Math.max(0, Date.parse(expiresAt) - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [expiresAt, onClose]);

  return (
    <section className="hooma-notification-whistle-room" aria-label="Whistle conversation">
      <header className="hooma-notification-conversation-header">
        <button
          type="button"
          className="hooma-notification-refresh"
          aria-label="Close conversation"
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
            "Whistle conversation"}
        </strong>
      </header>
      {error ? (
        <p role="alert">{authorized ? error : "This Whistle conversation is unavailable."}</p>
      ) : null}
      {error ? (
        <button
          className="hooma-notification-refresh"
          type="button"
          disabled={loading}
          onClick={() => void load()}
        >
          Retry conversation
        </button>
      ) : null}
      <WhistleRoom
        items={feed.items}
        loading={loading}
        emptyText="No Whistles are available in this conversation."
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />
      {replyUsername && authorized ? (
        <WhistleComposer
          label="Reply to this conversation"
          placeholder="Reply…"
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
