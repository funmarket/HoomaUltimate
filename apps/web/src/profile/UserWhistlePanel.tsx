import { useCallback, useMemo, useState } from "react";
import {
  createProfileApi,
  useHoomaFrontend,
  useWhistleConversation,
  WhistleAction,
  WhistleRoom,
  WhistleComposer,
} from "@hooma/frontend";
import { useAccount } from "../account/AccountProvider";

export function UserWhistlePanel({
  username,
  recipientName,
}: {
  readonly username: string;
  readonly recipientName: string;
}) {
  const { me, loading } = useAccount();
  const { authenticationHref } = useHoomaFrontend();

  if (me?.presentation.username === username || (!me && loading)) return null;
  if (!me) {
    const href = authenticationHref(`/profile/${encodeURIComponent(username)}`);
    return href ? (
      <a className="hooma-outline-control" href={href}>
        Sign in to Whistle
      </a>
    ) : null;
  }
  return (
    <DirectWhistle
      key={JSON.stringify([me.id, username])}
      username={username}
      recipientName={recipientName}
    />
  );
}

function DirectWhistle({ username, recipientName }: { username: string; recipientName: string }) {
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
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
    useWhistleConversation({ list, send, enabled: open });

  if (!open) {
    return (
      <div className="profile-whistle">
        <span className="muted">
          Send a short private signal that disappears at the sender’s daily reset.
        </span>
        <WhistleAction
          className="profile-whistle-trigger"
          type="button"
          label="Open Whistle"
          onClick={() => setOpen(true)}
        />
      </div>
    );
  }

  return (
    <div className="profile-whistle" aria-label={`Direct Whistle with ${recipientName}`}>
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
