import type { WhistleDraft, HoomaGPreset } from "@hooma/contracts/whistle";
import { useCallback, useMemo, useState } from "react";
import {
  useWhistleConversation,
  WhistleAction,
  WhistleRoom,
  WhistleComposer,
} from "@hooma/frontend/whistle";
import { createProfileApi } from "@hooma/frontend/profile";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import { useAccount } from "../account/AccountProvider";

export function UserWhistlePanel({
  username,
  recipientName,
  compact = false,
  triggerClassName,
  initiallyOpen = false,
}: {
  readonly username: string;
  readonly recipientName: string;
  readonly compact?: boolean;
  readonly initiallyOpen?: boolean;
  readonly triggerClassName?: string | undefined;
}) {
  const { me, loading } = useAccount();
  const { authenticationHref } = useHoomaFrontend();

  if (me?.presentation.username === username || (!me && loading)) return null;
  if (!me) {
    const href = authenticationHref(`/profile/${encodeURIComponent(username)}`);
    return href ? (
      <a className={triggerClassName ?? "hooma-outline-control"} href={href}>
        Sign in to Whistle
      </a>
    ) : null;
  }
  return (
    <DirectWhistle
      key={JSON.stringify([me.id, username])}
      username={username}
      recipientName={recipientName}
      compact={compact}
      triggerClassName={triggerClassName}
      initiallyOpen={initiallyOpen}
    />
  );
}

function DirectWhistle({
  username,
  recipientName,
  compact,
  triggerClassName,
  initiallyOpen,
}: {
  username: string;
  recipientName: string;
  compact: boolean;
  initiallyOpen: boolean;
  triggerClassName?: string | undefined;
}) {
  const { transport } = useHoomaFrontend();
  const profileApi = useMemo(() => createProfileApi(transport), [transport]);
  const [open, setOpen] = useState(initiallyOpen);
  const list = useCallback(
    (cursor?: string) => profileApi.directWhistles(username, cursor),
    [profileApi, username],
  );
  const send = useCallback(
    (body: WhistleDraft) => profileApi.sendDirectWhistle(username, body),
    [profileApi, username],
  );
  const sendHoomaG = useCallback((hoomaG: HoomaGPreset) => send({ hoomaG }), [send]);
  const {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    sending,
    error,
    loadOlder,
    submit,
    sendPreset,
    animatedWhistleId,
  } = useWhistleConversation({ list, send, sendHoomaG, enabled: open });

  if (!open && !compact) {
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

  const conversation = (
    <div
      className={compact ? "profile-whistle profile-whistle--sheet" : "profile-whistle"}
      aria-label={`Direct Whistle with ${recipientName}`}
    >
      {compact ? (
        <div className="profile-whistle__heading">
          <h3>Whistle {recipientName}</h3>
          <button type="button" aria-label="Close Whistle" onClick={() => setOpen(false)}>
            ×
          </button>
        </div>
      ) : null}
      <WhistleRoom
        animatedWhistleId={animatedWhistleId}
        items={feed.items}
        loading={loading}
        emptyText="No Whistles between you today."
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />

      <WhistleComposer
        onSelectPreset={sendPreset}
        pickerError={error}
        label={`Whistle ${recipientName}`}
        placeholder={`Whistle ${recipientName}`}
        value={body}
        onChange={setBody}
        onSubmit={submit}
        sending={sending}
        remaining={feed.remainingToday}
        variant="direct"
        compact={compact}
      />

      {error ? <p role="alert">{error}</p> : null}
    </div>
  );

  if (!compact) return conversation;
  return (
    <>
      <button
        type="button"
        className={triggerClassName ?? "hooma-outline-control hooma-outline-control--primary"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Whistle
      </button>
      {open ? conversation : null}
    </>
  );
}
