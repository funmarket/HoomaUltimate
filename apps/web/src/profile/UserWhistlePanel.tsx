import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createProfileApi,
  useHoomaFrontend,
  useWhistleConversation,
  WhistleAction,
  WhistleRoom,
  WhistleComposer,
} from "@hooma/frontend";

export function UserWhistlePanel({
  username,
  recipientName,
}: {
  readonly username: string;
  readonly recipientName: string;
}) {
  const { api, transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [isSelf, setIsSelf] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const list = useCallback(
    (cursor?: string) => profileApi.directWhistles(username, cursor),
    [profileApi, username],
  );
  const send = useCallback(
    (body: string) => profileApi.sendDirectWhistle(username, body),
    [profileApi, username],
  );
  const { feed, body, setBody, loading, loadingOlder, sending, error, loadOlder, submit } =
    useWhistleConversation({ list, send, enabled: open && isSelf === false });

  useEffect(() => {
    let active = true;
    void api.identity
      .meOptional()
      .then((me) => {
        if (active) setIsSelf(me?.presentation.username === username);
      })
      .catch(() => {
        if (active) setIsSelf(false);
      });
    return () => {
      active = false;
    };
  }, [api, username]);

  if (isSelf !== false) return null;

  if (!open) {
    return (
      <div className="profile-edit-form profile-inline-state">
        <span className="muted">Send a short private signal that disappears at the UTC reset.</span>
        <WhistleAction type="button" label="Open Whistle" onClick={() => setOpen(true)} />
      </div>
    );
  }

  return (
    <div className="profile-edit-form" aria-label={`Direct Whistle with ${recipientName}`}>
      <WhistleRoom
        items={feed.items}
        loading={loading}
        emptyText="No Whistles between you today."
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />

      <WhistleComposer
        label={`Whistle ${recipientName}`}
        placeholder={`Whistle ${recipientName}`}
        value={body}
        onChange={setBody}
        onSubmit={submit}
        sending={sending}
        remaining={feed.remainingToday}
        variant="direct"
      />

      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
