import { useCallback, useEffect, useMemo, useState } from "react";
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
  const [showHistory, setShowHistory] = useState(!replyUsername);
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
      <button type="button" className="hooma-notification-refresh" onClick={onClose}>
        Close conversation
      </button>
      {error ? (
        <p role="alert">{authorized ? error : "This Whistle conversation is unavailable."}</p>
      ) : null}
      {replyUsername && authorized ? (
        <WhistleComposer
          label="Reply to this conversation"
          placeholder="Write your reply"
          value={body}
          onChange={setBody}
          onSubmit={submit}
          sending={sending}
          remaining={feed.remainingToday}
          variant="direct"
        />
      ) : null}
      {replyUsername ? (
        <button
          className="hooma-notification-refresh"
          type="button"
          aria-expanded={showHistory}
          onClick={() => setShowHistory((current) => !current)}
        >
          {showHistory ? "Hide conversation" : "Open conversation"}
        </button>
      ) : null}
      {showHistory ? (
        <WhistleRoom
          items={feed.items}
          loading={loading}
          emptyText="No Whistles are available in this conversation."
          hasOlder={Boolean(feed.nextCursor)}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void loadOlder()}
        />
      ) : null}
    </section>
  );
}
